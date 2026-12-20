export const jobTabs = {
  quotes:'Quotations', parts:'Parts & procurement', progress:'Repair progress',
  billing:'Invoices & payments', quality:'Quality & handover', records:'Job history',
};

export const qualityItems = [
  'Approved work completed','Paintwork and colour checked','Panels and fittings aligned',
  'Lights, doors and glass checked','Interior clean and tools removed','No new damage found',
];

export const closed = job => ['Collected','Cancelled'].includes(job.status);
export const partsFunding = job => (job.payments || []).filter(payment => payment.purpose === 'Parts funding')
  .reduce((total,payment) => total + payment.amount - refunded(job,payment.id),0);
export const repairPayments = job => (job.payments || []).filter(payment => payment.purpose !== 'Parts funding')
  .reduce((total,payment) => total + payment.amount - refunded(job,payment.id),0);
const refunded = (job,paymentId) => (job.refunds || []).filter(item => item.paymentId === paymentId)
  .reduce((sum,item) => sum + item.amount,0);
export const availableRefund = (job,payment) => payment.amount - refunded(job,payment.id);
export const procurementCost = job => (job.parts || []).reduce((total,part) =>
  total + (part.source === 'Workshop purchase' ? part.received * part.unit : 0),0);
export const approvedTotal = job => (job.quotes || []).filter(quote => quote.status === 'Approved' || quote.status === 'Partially approved')
  .reduce((total,quote) => total + quote.lines.filter(line => line.approved)
    .reduce((sum,line) => sum + line.total + line.tax,0),0);
export const outstanding = job => Math.max(0,(job.invoice?.total || 0) - repairPayments(job) - (job.invoice?.partsCredit || 0));
export const quoteTotal = quote => quote.lines.reduce((total,line) => total + line.total + line.tax,0);

export function setupOperations(data) {
  data.settings ??= {name:'Demo workshop',travelRate:800,minimumCallout:0,roundTrip:true,vatRate:0};
  for (const key of ['products','services','sales','suppliers','outbox','activity','staff']) data[key] ??= [];
  for (const job of data.jobs) {
    for (const key of ['quotes','parts','progress','payments','cases','qualityHistory','tasks','expenses','revisions','refunds']) job[key] ??= [];
  }
  return data;
}

const eventTime = () => new Date().toISOString();
const requireValue = (value,message) => {
  if (!value) throw new Error(message);
  return value;
};
export function moneyInput(value) {
  const number = Number(value);
  if (value === '' || value == null || !Number.isFinite(number) || number < 0 || number > 100000000) {
    throw new Error('Enter a valid amount.');
  }
  return Math.round(number * 100);
}
function quantity(value) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000) throw new Error('Enter a whole quantity greater than zero.');
  return amount;
}
export function travelFee(distance,settings) {
  const km = Number(distance);
  if (distance === '' || distance == null || !Number.isFinite(km) || km < 0 || km > 10000) throw new Error('Enter a valid one-way distance.');
  const billableKm = settings.roundTrip ? km * 2 : km;
  return {km,billableKm,fee:Math.max(settings.minimumCallout,Math.round(billableKm * settings.travelRate))};
}

function record(data,job,action,actor) {
  data.activity.unshift({job:job?.number || '',action,actor:actor || data.settings.name,at:eventTime()});
}
function queueMessage(data,job,title,note,photos = []) {
  const booking = data.bookings.find(item => item.id === job.booking_id);
  const vehicle = data.vehicles.find(item => item.id === booking.vehicle_id);
  const customer = data.customers.find(item => item.id === vehicle.customer_id);
  data.outbox.unshift({id:crypto.randomUUID(),jobId:job.id,reference:job.number,recipient:customer.email || '',
    subject:title + ' · ' + job.number,message:'Hello ' + customer.name + ',\n\n' + note +
      '\n\n' + data.settings.name,photos,at:eventTime()});
}

function addQuote(data,job,values,context) {
  if (job.invoice) throw new Error('This job already has a final invoice.');
  if (job.quality?.result === 'Pass') {
    job.quality = null;
    job.status = 'Work in Progress';
  }
  if (!values.validUntil || values.validUntil < eventTime().slice(0,10)) throw new Error('Use today’s date or a future date for quotation validity.');
  const previous = context.find(quote => quote.id === values.quoteId);
  if (values.quoteId && (!previous || !['Awaiting approval','Rejected'].includes(previous.status))) {
    throw new Error('Only a pending or rejected quotation can be revised.');
  }
  const lines = values.lines.map(item => {
    const total = quantity(item.qty) * moneyInput(item.price);
    return {description:requireValue(item.description,'Enter a description for each line.'),category:item.category,
      quantity:Number(item.qty),unit:moneyInput(item.price),total,tax:Math.round(total * data.settings.vatRate / 100)};
  });
  if (job.site && !job.confirmed) lines.push({description:'Travel charge · ' + job.site.billableKm + ' km',
    category:'Travel',quantity:1,unit:job.site.fee,total:job.site.fee,tax:Math.round(job.site.fee * data.settings.vatRate / 100)});
  if (!lines.length) throw new Error('Add at least one repair line.');
  const root = previous?.root || 'QT-' + job.number.slice(3) + '-' + String(context.length + 1);
  const version = previous ? previous.version + 1 : 1;
  const quote = {id:crypto.randomUUID(),root,version,number:root + '-V' + version,lines,at:eventTime(),
    validUntil:values.validUntil,terms:values.terms,status:'Awaiting approval',change:values.change};
  if (previous) previous.status = 'Superseded';
  context.push(quote);
  if (!job.confirmed) job.status = 'Awaiting Customer Approval';
  queueMessage(data,job,'Quotation for review','Quotation ' + quote.number + ' is ready for review.');
}

function decideQuote(data,job,values) {
  const quote = requireValue(job.quotes.find(item => item.id === values.quoteId),'Quotation unavailable.');
  if (quote.status !== 'Awaiting approval') throw new Error('This quotation has already been decided or revised.');
  if (values.decision === 'Approve' && quote.validUntil < eventTime().slice(0,10)) throw new Error('This quotation has expired. Create a revision.');
  const selected = values.selected.map(Number);
  if (values.decision === 'Approve' && !selected.length) throw new Error('Select at least one line to approve.');
  if (values.decision === 'Approve' && quote.lines.some((line,index) => line.category === 'Travel' && !selected.includes(index))) {
    throw new Error('The customer must approve the travel charge before the visit.');
  }
  quote.lines.forEach((line,index) => {line.approved = values.decision === 'Approve' && selected.includes(index);});
  const count = quote.lines.filter(line => line.approved).length;
  quote.status = count === 0 ? 'Rejected' : count === quote.lines.length ? 'Approved' : 'Partially approved';
  quote.decision = {customer:values.actor,method:values.method,at:eventTime()};
  if (count) {
    if (!job.confirmed) job.status = 'Approved';
    job.confirmed = true;
    queueMessage(data,job,'Quotation approved','We recorded your approval of quotation ' + quote.number + '.');
  }
}

function addProgress(data,job,values) {
  if (!job.confirmed) throw new Error('Approve the repair quotation before recording repair work.');
  if (values.status === 'Work in Progress' && job.parts.some(part => part.received < part.quantity)) {
    throw new Error('Receive all required parts before starting repair work.');
  }
  if (values.status === 'Quality Check' && job.quotes.some(quote => quote.status === 'Awaiting approval')) {
    throw new Error('Resolve pending quotations before submitting the repair for quality inspection.');
  }
  if (job.site && !['Arrived On Site','Work in Progress','Awaiting Parts','Follow-Up Required'].includes(job.site.status)) {
    throw new Error('Record the technician’s arrival before starting on-site repairs.');
  }
  if (values.status === 'Quality Check' && job.tasks.some(task => !task.completedAt)) {
    throw new Error('Complete assigned tasks before submitting the repair for inspection.');
  }
  if (job.status !== values.status && job.quality?.result === 'Pass') job.quality = null;
  job.status = values.status;
  job.progress.unshift({at:eventTime(),actor:values.actor,status:values.status,internal:values.internal,
    customerNote:values.customerNote,photos:values.photos});
  if (values.customerNote) queueMessage(data,job,'Repair progress',values.customerNote,values.photos);
}

function addPart(data,job,values) {
  const product = data.products.find(item => item.id === values.productId);
  const amount = quantity(values.quantity);
  if (values.source === 'Inventory') {
    if (!product || product.stock < amount) throw new Error('There is insufficient inventory for this part.');
    product.stock -= amount;
  }
  job.parts.push({id:crypto.randomUUID(),name:product?.name || requireValue(values.name,'Enter a part name.'),
    quantity:amount,received:values.source === 'Inventory' ? amount : 0,
    source:values.source,unit:product?.cost ?? moneyInput(values.unit),supplierId:values.supplierId,
    reference:values.reference,condition:'',at:eventTime()});
}

function receivePart(data,job,values) {
  const part = requireValue(job.parts.find(item => item.id === values.partId),'Part unavailable.');
  const received = quantity(values.quantity);
  if (part.received + received > part.quantity) throw new Error('Received quantity exceeds the quantity ordered.');
  if (part.source === 'Workshop purchase') requireValue(values.reference,'Enter the supplier invoice or receipt reference.');
  part.received += received;
  part.condition = values.condition;
  part.deliveries ??= [];
  part.deliveries.push({received,condition:values.condition,reference:values.reference,at:eventTime()});
  if (part.source === 'Workshop purchase') queueMessage(data,job,'Parts purchased','We received ' + received + ' × ' + part.name + '.');
}

function addPayment(job,values) {
  const amount = moneyInput(values.amount);
  if (!amount) throw new Error('Payment amount must be greater than zero.');
  if (job.payments.some(item => item.reference === values.reference && item.method === values.method)) {
    throw new Error('A payment with that method and reference already exists.');
  }
  job.payments.push({id:crypto.randomUUID(),reference:values.reference,amount,method:values.method,purpose:values.purpose,at:eventTime()});
}

function inspect(data,job,values) {
  if (job.status !== 'Quality Check') throw new Error('Move the repair to Quality Check before inspecting.');
  if (values.result === 'Pass' && (values.checks.length !== qualityItems.length || !values.photos.length)) {
    throw new Error('Complete every checklist item and attach a final photo before passing inspection.');
  }
  if (values.result === 'Fail') requireValue(values.notes,'Record the corrective work required.');
  job.quality = {at:eventTime(),result:values.result,actor:values.actor,notes:values.notes,checks:values.checks,photos:values.photos};
  job.qualityHistory.unshift(job.quality);
  job.status = values.result === 'Pass' ? (job.site ? 'Quality Check' : 'Ready for Collection') : 'Work in Progress';
  if (values.result === 'Pass') queueMessage(data,job,job.site ? 'Quality inspection passed' : 'Ready for collection',
    job.site ? 'Your on-site repair has passed quality inspection.' : 'Your vehicle has passed quality inspection and is ready for collection.');
}

function handover(data,job,values) {
  if (job.quality?.result !== 'Pass' || (!job.site && job.status !== 'Ready for Collection')) throw new Error('A passed quality inspection is required.');
  if (!job.invoice || outstanding(job)) throw new Error('Issue and settle the invoice before closing the job.');
  job.handover = {at:eventTime(),collector:values.actor,verification:values.verification,items:values.items,signature:values.signature};
  job.status = 'Collected';
  if (job.site) job.site.status = 'Completed';
  queueMessage(data,job,'Job completed','Your repair has been completed. Thank you for choosing ' + data.settings.name + '.');
}

function createSale(data,values) {
  const lines = values.lines.map(item => {
    const catalog = item.category === 'Product' ? data.products : data.services;
    const entry = requireValue(catalog.find(record => record.id === item.description),'Select a valid product or service.');
    const amount = quantity(item.qty);
    if (item.category === 'Product') {
      if (entry.stock < amount) throw new Error('Insufficient stock for ' + entry.name + '.');
      entry.stock -= amount;
    }
    const net = amount * entry.price;
    return {description:entry.name,category:item.category,quantity:amount,unit:entry.price,
      total:net,tax:Math.round(net * data.settings.vatRate / 100)};
  });
  if (!lines.length) throw new Error('Add at least one product or service.');
  const customer = values.customerId && data.customers.find(item => item.id === values.customerId);
  if (values.jobId && !data.jobs.some(item => item.id === values.jobId)) throw new Error('Select a valid job card.');
  const sale = {id:crypto.randomUUID(),number:'SALE-' + String(data.sales.length + 1).padStart(5,'0'),
    customer:customer?.name || values.customer || 'Walk-in customer',customerId:customer?.id || '',
    vehicle:values.vehicle,jobId:values.jobId,at:eventTime(),method:values.method,lines};
  sale.total = quoteTotal(sale);
  data.sales.unshift(sale);
}

export function applyOperation(data,job,type,values) {
  if (job && closed(job) && !['case','expense','refund'].includes(type)) throw new Error('This job is closed. Use Job history to add a warranty case or enquiry.');
  switch (type) {
    case 'quote':
      addQuote(data,job,values,job.quotes);
      break;
    case 'approval':
      decideQuote(data,job,values);
      break;
    case 'part':
      addPart(data,job,values);
      break;
    case 'receive':
      receivePart(data,job,values);
      break;
    case 'progress':
      addProgress(data,job,values);
      break;
    case 'payment':
      addPayment(job,values);
      break;
    case 'invoice': {
      if (!job.confirmed || job.invoice) throw new Error('An approved quotation is required and each job may have only one final invoice.');
      if (job.quotes.some(quote => quote.status === 'Awaiting approval')) throw new Error('Resolve pending quotations before invoicing.');
      const lines = job.quotes.filter(quote => ['Approved','Partially approved'].includes(quote.status))
        .flatMap(quote => quote.lines.filter(line => line.approved));
      const total = approvedTotal(job);
      const allowedCredit = Math.min(partsFunding(job),procurementCost(job),
        lines.filter(line => line.category === 'Parts').reduce((sum,line) => sum + line.total + line.tax,0));
      const partsCredit = moneyInput(values.credit);
      if (partsCredit > allowedCredit) throw new Error('Parts funding credit exceeds the verified parts cost, funding received, or approved parts charges.');
      job.invoice = {number:'INV-' + job.number.slice(3),total,partsCredit,lines,at:eventTime()};
      if (outstanding(job)) queueMessage(data,job,'Payment due','Your invoice ' + job.invoice.number + ' is ready. Amount due: R ' + (outstanding(job) / 100).toFixed(2));
      break;
    }
    case 'quality':
      inspect(data,job,values);
      break;
    case 'handover':
      handover(data,job,values);
      break;
    case 'supplier':
      data.suppliers.push({id:crypto.randomUUID(),...values});
      break;
    case 'staff':
      data.staff.push({id:crypto.randomUUID(),...values});
      break;
    case 'product': {
      const sku = values.sku.toUpperCase();
      if (data.products.some(item => item.sku === sku)) throw new Error('That SKU already exists.');
      const stock = Number(values.stock);
      if (!Number.isSafeInteger(stock) || stock < 0 || stock > 100000) throw new Error('Enter a valid starting quantity.');
      data.products.push({id:crypto.randomUUID(),name:values.name,sku,price:moneyInput(values.price),cost:moneyInput(values.cost),stock});
      break;
    }
    case 'stock': {
      const product = requireValue(data.products.find(item => item.id === values.productId),'Product unavailable.');
      const change = quantity(values.quantity) * (values.direction === 'Remove' ? -1 : 1);
      if (product.stock + change < 0) throw new Error('Adjustment would make stock negative.');
      product.stock += change;
      break;
    }
    case 'service':
      data.services.push({id:crypto.randomUUID(),name:values.name,category:values.category,price:moneyInput(values.price)});
      break;
    case 'sale':
      createSale(data,values);
      break;
    case 'settings': {
      const vatRate = Number(values.vatRate);
      if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) throw new Error('Enter a VAT rate from 0 to 100.');
      data.settings = {name:values.name,travelRate:moneyInput(values.travelRate),minimumCallout:moneyInput(values.minimumCallout),
        roundTrip:values.distance === 'Return trip',vatRate};
      break;
    }
    case 'dispatch': {
      if (!job.site || !job.confirmed) throw new Error('Customer approval of the site visit quotation is required before dispatch.');
      const sequence = ['Booked','Confirmed','Technician Assigned','En Route','Arrived On Site','Work in Progress'];
      const current = sequence.indexOf(job.site.status);
      const next = sequence.indexOf(values.status);
      if (!['Awaiting Parts','Follow-Up Required','Cancelled'].includes(values.status) &&
          current >= 0 && (next < current || next > current + 1)) throw new Error('Update the dispatch stages in sequence.');
      job.site.status = values.status;
      job.site.events ??= [];
      job.site.events.unshift({status:values.status,at:eventTime(),actor:values.actor,note:values.notes});
      if (values.status === 'Cancelled') {
        job.status = 'Cancelled';
        job.cancellation_reason = requireValue(values.notes,'Enter a cancellation reason.');
      }
      break;
    }
    case 'task': {
      const hours = Number(values.hours);
      if (!Number.isFinite(hours) || hours < 0 || hours > 10000) throw new Error('Enter valid estimated hours.');
      job.tasks.push({id:crypto.randomUUID(),name:values.name,technician:values.technician,
        department:values.department,hours,createdAt:eventTime()});
      if (job.quality?.result === 'Pass') {
        job.quality = null;
        job.status = 'Work in Progress';
      }
      break;
    }
    case 'complete-task': {
      const task = requireValue(job.tasks.find(item => item.id === values.taskId),'Task unavailable.');
      if (task.completedAt) throw new Error('This task is already complete.');
      const hours = Number(values.hours);
      if (!Number.isFinite(hours) || hours < 0 || hours > 10000) throw new Error('Enter valid actual hours.');
      Object.assign(task,{completedAt:eventTime(),actualHours:hours,completedBy:values.actor,notes:values.notes});
      break;
    }
    case 'refund': {
      const payment = requireValue(job.payments.find(item => item.id === values.paymentId),'Original payment unavailable.');
      const amount = moneyInput(values.amount);
      if (!amount || amount > availableRefund(job,payment)) throw new Error('Refund amount exceeds the remaining original payment amount.');
      if (payment.purpose === 'Parts funding' && amount > Math.max(0,partsFunding(job) - procurementCost(job))) {
        throw new Error('Refund exceeds the unspent parts funding balance.');
      }
      if (job.refunds.some(item => item.reference === values.reference)) throw new Error('That refund reference already exists.');
      job.refunds.push({at:eventTime(),paymentId:payment.id,amount,reference:values.reference,reason:values.reason,actor:values.actor});
      break;
    }
    case 'expense': {
      const amount = moneyInput(values.amount);
      if (!amount) throw new Error('Enter an expense greater than zero.');
      job.expenses.push({at:eventTime(),category:values.category,reference:values.reference,amount});
      break;
    }
    case 'reschedule': {
      const booking = requireValue(data.bookings.find(item => item.id === job.booking_id),'Booking unavailable.');
      const previous = booking.due_date;
      if (previous === values.due_date) throw new Error('Choose a different target date.');
      job.revisions.push({previous,next:values.due_date,reason:values.reason,at:eventTime()});
      booking.due_date = values.due_date;
      queueMessage(data,job,'Revised completion date','Your revised target completion date is ' + values.due_date + '. ' +
        (values.customerNote || 'Please contact the workshop if you have a question.'));
      break;
    }
    case 'case':
      job.cases.unshift({at:eventTime(),...values});
      break;
    default:
      throw new Error('Unknown operation.');
  }
  record(data,job,values.reason ? type + ' · ' + values.reason : type,values.actor);
}

export function addSiteVisit(data,values) {
  const vehicle = requireValue(data.vehicles.find(item => item.id === values.vehicle_id),'Select a vehicle.');
  const travel = travelFee(values.km,data.settings);
  const serial = new Date().getFullYear() + '-' + String(data.bookings.length + 1).padStart(5,'0');
  const booking = {id:crypto.randomUUID(),reference:'SV-' + serial,vehicle_id:vehicle.id,intake_at:eventTime(),
    due_date:values.due_date,technician:values.technician,damage:values.damage};
  const job = {id:crypto.randomUUID(),booking_id:booking.id,number:'JC-' + serial,status:'Booked',confirmed:false,notes:'',
    site:{...travel,address:values.address,contact:values.contact,appointment:values.appointment,status:'Booked',events:[]}};
  data.bookings.push(booking);
  data.jobs.push(job);
  setupOperations(data);
  record(data,job,'Site visit booked');
  queueMessage(data,job,'Site visit booking','Your site visit was booked for ' + values.appointment + '.');
  return job.id;
}


