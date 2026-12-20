import { jobTabs, qualityItems, closed, quoteTotal, outstanding, partsFunding, repairPayments,
  procurementCost, approvedTotal, applyOperation, addSiteVisit, setupOperations, availableRefund } from './operations.js';

const paymentMethods = ['Cash','EFT','Card','Bank transfer','Insurance payment'];
const categories = ['Parts','Labour','Spray painting','Materials','Third-party services','Other'];
const repairStages = ['Awaiting Parts','Work in Progress','Panel Beating Completed','Spray Painting In Progress',
  'Assembly In Progress','On Hold','Quality Check'];
const dispatchStages = ['Confirmed','Technician Assigned','En Route','Arrived On Site','Work in Progress',
  'Awaiting Parts','Follow-Up Required','Cancelled'];
const modules = {
  sites:'Site visits', catalog:'Inventory & services', sales:'Quick sales', suppliers:'Suppliers',
  calendar:'Workshop calendar', reports:'Reports', outbox:'Email drafts', settings:'Workshop settings',
};
const actions = {sites:['site','Schedule a visit'],catalog:['product','Add product'],
  sales:['sale','New sale'],suppliers:['supplier','Add supplier'],settings:['settings','Edit settings']};
const tabActions = {
  quotes:[['quote','New quotation']],parts:[['part','Add required part']],progress:[['progress','Record progress'],['task','Assign task'],['reschedule','Revise target date']],
  billing:[['payment','Record payment'],['invoice','Issue invoice'],['expense','Record expense']],quality:[['quality','Record inspection'],['handover','Complete handover']],
  records:[['case','Log enquiry or warranty case']],
};
const zar = new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'});
const money = amount => zar.format((amount || 0) / 100);
const timestamp = value => value ? new Date(value).toLocaleString('en-ZA') : '—';

export function readPhoto(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Upload JPEG, PNG or WebP images.');
  if (file.size > 12 * 1024 * 1024) throw new Error('Each photo must be under 12 MB.');
  return createImageBitmap(file).then(bitmap => {
    const ratio = Math.min(1,1000 / Math.max(bitmap.width,bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1,Math.round(bitmap.height * ratio));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg',0.68);
  });
}

export function createOperationsUI(ui) {
  const {main,dialog,escape,details,table,showDialog,notify} = ui;
  const data = () => ui.getData();
  const jobs = () => ui.getJobs();
  const jobFor = key => jobs().find(item => item.id === key);
  const action = (type,label,key='',ref='') => '<button type="button" class="secondary" data-op="' + type +
    '" data-key="' + escape(key) + '" data-ref="' + escape(ref) + '">' + escape(label) + '</button>';
  const print = (kind,label,key,ref='') => action('print-' + kind,label,key,ref);
  const imageList = photos => (photos || []).length ? '<div class="repair-photos">' + photos.filter(src =>
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src)).map((src,index) =>
    '<img src="' + src + '" alt="Repair photograph ' + (index+1) + '">').join('') + '</div>' : '';
  const bar = items => items.length ? '<div class="workflow-actions">' + items.join('') + '</div>' : '';
  const refLink = (item,label=item.number) => action('workspace',label,item.id);
  const asOption = records => records.map(record => [record.id,record.name]);
  const jobOptions = () => jobs().map(job => [job.id,job.number + ' · ' + job.vehicle.registration]);
  const filterReports = () => [...main.querySelectorAll('[data-report]')].reduce((result,input) =>
    ({...result,[input.dataset.report]:input.value.trim()}),{});
  const select = (name,options,selected='',required=true) => '<select name="' + name + '"' +
    (required ? ' required' : '') + '>' + options.map(option => {
      const [value,label] = Array.isArray(option) ? option : [option,option];
      return '<option value="' + escape(value) + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + escape(label) + '</option>';
    }).join('') + '</select>';
  const input = (name,label,{type='text',value='',required=true,min=0,step='any',wide=false,options}={}) => {
    const attrs = ' name="' + name + '"' + (required ? ' required' : '');
    let control;
    if (options) control = select(name,options,value,required);
    else if (type === 'textarea') control = '<textarea' + attrs + ' maxlength="3000">' + escape(value) + '</textarea>';
    else if (type === 'file') control = '<input' + attrs + ' type="file" accept="image/jpeg,image/png,image/webp" multiple>';
    else control = '<input type="' + type + '"' + attrs + ' value="' + escape(value) + '"' +
      (type === 'number' ? ' min="' + min + '" step="' + step + '"' : ' maxlength="240"') + '>';
    return '<label' + (wide || type === 'textarea' || type === 'file' ? ' class="wide"' : '') + '><span>' +
      escape(label) + '</span>' + control + '</label>';
  };
  const text = (name,label,value='') => input(name,label,{value});
  const optional = (name,label,type='text') => input(name,label,{type,required:false});
  const amount = (name,label,value='0.00') => input(name,label,{type:'number',value,step:'0.01'});
  const whole = (name,label,value='1') => input(name,label,{type:'number',value,step:'1'});
  const pick = (name,label,options,value='',required=true) => input(name,label,{options,value,required});
  const notes = (name,label,required=false) => input(name,label,{type:'textarea',required});
  const photos = (required=false) => input('photos','Photos (up to 4)',{type:'file',required});
  const checked = (name,value,label) => '<label class="check-item"><input type="checkbox" name="' + name +
    '" value="' + escape(value) + '"><span>' + escape(label) + '</span></label>';
  const staff = (label='Recorded by') => '<label><span>' + escape(label) + '</span><input name="actor" list="workshop-staff" value="' +
    escape(data().settings.name) + '" required><datalist id="workshop-staff">' + data().staff.map(item =>
      '<option value="' + escape(item.name) + '"></option>').join('') + '</datalist></label>';
  const lineTable = lines => table(['Item','Category','Qty','Unit price','VAT','Total'],lines.map(line =>
    [escape(line.description),escape(line.category),line.quantity,money(line.unit),money(line.tax),money(line.total + line.tax)]),'No line items.');
  const auditTable = items => table(['Action','Job card','Recorded by','Time'],items.map(event =>
    [escape(event.action),escape(event.job || '—'),escape(event.actor),timestamp(event.at)]),'No activity recorded.');

  let activeJob = '';
  let activeTab = 'quotes';

  function jobWorkspace(job,tab=activeTab) {
    activeJob = job.id;
    activeTab = tab;
    const tabs = Object.entries(jobTabs).map(([id,label]) =>
      '<button type="button" class="secondary" data-op="tab" data-ref="' + id + '" data-key="' + escape(job.id) + '"' +
      (id === tab ? ' aria-current="page"' : '') + '>' + label + '</button>').join('');
    const buttons = (tabActions[tab] || []).filter(([kind]) => !closed(job) || kind === 'case')
      .filter(([kind]) => kind !== 'invoice' || !job.invoice).map(([kind,label]) => action(kind,label,job.id));
    if (tab === 'records') buttons.push(print('intake','Print intake',job.id),action('customer-view','Customer preview',job.id));
    if (tab === 'billing' && job.invoice) buttons.push(print('invoice','Print invoice',job.id));
    if (tab === 'quality' && job.handover) buttons.push(print('handover','Print handover',job.id));
    if (tab === 'progress' && job.site && !closed(job)) buttons.push(action('dispatch','Update dispatch',job.id));
    showDialog(job.number + ' · ' + jobTabs[tab],details([
      ['Vehicle',job.vehicle.registration + ' · ' + job.vehicle.make + ' ' + job.vehicle.model],
      ['Customer',job.customer.name],['Status',job.status],['Job card',job.confirmed ? 'Confirmed' : 'Draft'],
      ...(job.site ? [['Site visit',job.site.status],['Travel charge',money(job.site.fee)]] : []),
    ]) + '<nav class="workflow-tabs" aria-label="Job card">' + tabs + '</nav>' +
      bar(buttons) + renderJobTab(job,tab));
    dialog.classList.add('workflow-dialog');
  }

  function renderJobTab(job,tab) {
    if (tab === 'quotes') return table(['Quotation','Status','Total','Valid until',''],job.quotes.slice().reverse().map(quote => [
      escape(quote.number),escape(quote.status),money(quoteTotal(quote)),escape(quote.validUntil),
      print('quote','Print',job.id,quote.id) + (!closed(job) && quote.status === 'Awaiting approval' ? action('approval','Record decision',job.id,quote.id) : '') +
      (!closed(job) && ['Awaiting approval','Rejected'].includes(quote.status) ? action('quote','Revise',job.id,quote.id) : ''),
    ]),'No quotations yet.');
    if (tab === 'parts') return table(['Part','Source','Required','Received','Unit cost',''],job.parts.map(part => [
      escape(part.name),escape(part.source),part.quantity,part.received,money(part.unit),
      (!closed(job) && part.received < part.quantity ? action('receive','Receive',job.id,part.id) : '') +
        (part.source === 'Workshop purchase' ? print('purchase','Print order',job.id,part.id) : ''),
    ]),'No parts recorded.');
    if (tab === 'progress') return '<h3>Repair tasks</h3>' + table(['Task','Technician','Estimated hours','Actual hours','Status',''],job.tasks.map(task =>
      [escape(task.name),escape(task.technician),task.hours,task.actualHours ?? '—',task.completedAt ? 'Complete' : 'Open',
        !task.completedAt && !closed(job) ? action('complete-task','Mark complete',job.id,task.id) : '']),'No repair tasks assigned.') + (job.site ? details([['Address',job.site.address],['Contact',job.site.contact],
      ['Appointment',timestamp(job.site.appointment)],['Dispatch status',job.site.status],['Billable distance',job.site.billableKm + ' km']]) +
      table(['Dispatch','Time','Recorded by'],job.site.events.map(event => [escape(event.status),timestamp(event.at),escape(event.actor)]),'No dispatch updates.') : '') +
      (job.progress.map(event => '<article class="workflow-entry"><h3>' + escape(event.status) + '</h3><p class="sub">' +
        escape(event.actor) + ' · ' + timestamp(event.at) + '</p>' +
        details([['Customer update',event.customerNote],['Internal notes',event.internal]]) + imageList(event.photos) + '</article>').join('') || '<p class="empty">No repair updates.</p>');
    if (tab === 'billing') return details([['Approved work',money(approvedTotal(job))],['Invoice',job.invoice?.number],
      ['Repair payments',money(repairPayments(job))],['Invoice balance',job.invoice ? money(outstanding(job)) : 'No invoice issued'],
      ['Parts funding received',money(partsFunding(job))],['Supplier parts expenditure',money(procurementCost(job))],
      ['Unspent parts funding',money(Math.max(0,partsFunding(job) - procurementCost(job)))],
      ['Parts funding applied to invoice',money(job.invoice?.partsCredit)],['Other job expenses',money(job.expenses.reduce((sum,item) => sum + item.amount,0))]]) +
      table(['Payment reference','Method','Allocation','Amount',''],job.payments.map(payment => [
        escape(payment.reference),escape(payment.method),escape(payment.purpose),money(payment.amount),
        print('receipt','Print receipt',job.id,payment.id) + (availableRefund(job,payment) ? action('refund','Record refund',job.id,payment.id) : ''),
      ]),'No payments recorded.') + (job.refunds.length ? '<h3>Refunds</h3>' + table(['Reference','Amount','Reason','Recorded by'],
        job.refunds.map(item => [escape(item.reference),money(item.amount),escape(item.reason),escape(item.actor)]),'No refunds.') : '');
    if (tab === 'quality') return details([['Latest inspection',job.quality?.result],['Inspected by',job.quality?.actor],
      ['Corrective action or notes',job.quality?.notes],['Handed over to',job.handover?.collector],['Handover time',timestamp(job.handover?.at)]]) +
      imageList(job.quality?.photos) +
      table(['Inspection result','Inspector','Date','Notes'],job.qualityHistory.map(item =>
        [escape(item.result),escape(item.actor),timestamp(item.at),escape(item.notes)]),'No inspections recorded.');
    return imageList(job.booking.intake_photos) +
      details([['Intake acknowledged by',job.booking.acknowledged_by]]) +
      table(['Previous target','Revised target','Delay reason','Recorded'],job.revisions.map(item =>
        [escape(item.previous || '—'),escape(item.next),escape(item.reason),timestamp(item.at)]),'No completion date revisions.') +
      table(['Case','Subject','Outcome','Recorded by','Time'],job.cases.map(item =>
      [escape(item.category),escape(item.subject),escape(item.notes),escape(item.actor),timestamp(item.at)]),'No enquiries or warranty cases.') +
      '<h3>Activity</h3>' + auditTable(data().activity.filter(item => item.job === job.number));
  }

  function lineEditor(mode,record={},index=1) {
    const sale = mode === 'sale';
    const category = sale ? pick('lineCategory','Item type',['Product','Service'],record.category || 'Product') :
      pick('lineCategory','Category',categories,record.category || 'Labour');
    const description = sale ? pick('lineDescription','Product or service',[['','Choose an item'],
      ...data().products.map(item => [item.id,item.name + ' · ' + money(item.price) + ' · ' + item.stock + ' in stock']),
      ...data().services.map(item => [item.id,item.name + ' · ' + money(item.price)])]) :
      input('lineDescription','Description',{value:record.description || '',required:false});
    return '<fieldset class="line-item"><legend>Line ' + index + '</legend>' + category + description +
      whole('lineQty','Quantity',record.quantity || 1) + (sale ? '' : amount('linePrice','Unit price',record.unit ? record.unit / 100 : '0.00')) +
      action('remove-line','Remove') + '</fieldset>';
  }

  function formFields(type,job,ref) {
    const configs = {
      site: () => pick('vehicle_id','Customer vehicle',[['','Choose a vehicle'],...data().vehicles.map(vehicle =>
        [vehicle.id,vehicle.registration + ' · ' + data().customers.find(person => person.id === vehicle.customer_id).name])]) +
        text('address','Site address') + text('contact','On-site contact and number') + input('appointment','Appointment',{type:'datetime-local'}) +
        input('due_date','Target completion',{type:'date',required:false}) + optional('technician','Technician') + notes('damage','Work requested',true) +
        amount('km','One-way distance (km)'),
      quote: () => {
        const previous = job.quotes.find(item => item.id === ref);
        const originals = previous?.lines.filter(line => line.category !== 'Travel') || [{}];
        const travel = job.site && !job.confirmed ? '<p class="sub wide">Travel charge of ' + money(job.site.fee) + ' will be added automatically.</p>' : '';
        return input('validUntil','Valid until',{type:'date',value:previous?.validUntil || ''}) +
          input('change','Additional damage or change request',{value:previous?.change || '',required:false}) +
          input('terms','Terms and payment instructions',{type:'textarea',value:previous?.terms || '',required:false}) + travel +
          '<div class="line-editor wide">' + originals.map((line,index) => lineEditor(type,line,index+1)).join('') + '</div>' + action('add-line','Add line','','quote');
      },
      approval: () => {
        const quote = job.quotes.find(item => item.id === ref);
        return '<fieldset class="wide checklist"><legend>Approved lines</legend>' +
          quote.lines.map((line,index) => checked('selected',index,line.description + ' · ' + money(line.total + line.tax))).join('') + '</fieldset>' +
          pick('decision','Decision',['Approve','Reject']) + text('actor','Customer or authorised approver',job.customer.name) +
          pick('method','Approval method',['Signed copy','Email','In person','Phone']);
      },
      part: () => pick('source','Source',['Customer supplied','Workshop purchase','Inventory']) +
        optional('name','Part name') + pick('productId','Inventory item',[['','Choose if using inventory'],...asOption(data().products)],'',false) +
        whole('quantity','Quantity') + amount('unit','Unit cost') +
        pick('supplierId','Supplier',[['','Select supplier'],...asOption(data().suppliers)],'',false) + optional('reference','Supplier quote or order reference'),
      receive: () => whole('quantity','Quantity received') + text('condition','Condition') + optional('reference','Supplier invoice or receipt reference'),
      progress: () => pick('status','Repair stage',repairStages) + staff() + notes('internal','Internal notes') +
        notes('customerNote','Customer-visible update') + photos(),
      payment: () => amount('amount','Amount') + pick('method','Payment method',paymentMethods) +
        pick('purpose','Allocate to',['Repair deposit','Labour payment','Final settlement','Parts funding']) + text('reference','Payment reference'),
      invoice: () => '<p class="sub wide">Approved work totals ' + money(approvedTotal(job)) +
        '. Credit only customer parts funding that has been reconciled against actual supplier costs.</p>' + amount('credit','Reconciled parts funding credit'),
      quality: () => pick('result','Inspection result',['Pass','Fail']) + staff('Inspector') +
        '<fieldset class="wide checklist"><legend>Final inspection checklist</legend>' + qualityItems.map(item => checked('checks',item,item)).join('') +
        '</fieldset>' + notes('notes','Corrective action or notes') + photos(),
      handover: () => text('actor','Person accepting the vehicle',job.customer.name) + text('verification','Identity or release verification') +
        optional('items','Keys and accessories handed over') + text('signature','Customer acknowledgement (type full name)'),
      supplier: () => text('name','Supplier name') + optional('contact','Contact person') + optional('email','Email','email') +
        optional('phone','Phone','tel') + optional('address','Address') + optional('category','Supplier category'),
      staff: () => text('name','Employee name') + pick('role','Workshop role',['Owner','Manager','Receptionist','Technician','Quality inspector']) +
        optional('department','Department') + optional('skills','Skills'),
      product: () => text('name','Product name') + text('sku','SKU') + amount('cost','Unit cost') + amount('price','Selling price') + whole('stock','Starting stock','0'),
      stock: () => pick('productId','Product',asOption(data().products),ref) + pick('direction','Adjustment',['Add','Remove']) +
        whole('quantity','Quantity') + text('reason','Reason'),
      service: () => text('name','Service name') + pick('category','Service type',['Minor service','Major service','Other']) + amount('price','Standard price'),
      sale: () => pick('customerId','Existing customer',[['','Walk-in'],...asOption(data().customers)],'',false) +
        optional('customer','Walk-in name') + optional('vehicle','Vehicle registration or description') +
        pick('jobId','Link to job card',[['','No linked job'],...jobOptions()], '',false) + pick('method','Payment method',paymentMethods) +
        '<div class="line-editor wide">' + lineEditor('sale') + '</div>' + action('add-line','Add line','','sale'),
      settings: () => text('name','Workshop name',data().settings.name) + amount('travelRate','Travel rate per km',data().settings.travelRate / 100) +
        amount('minimumCallout','Minimum call-out charge',data().settings.minimumCallout / 100) +
        pick('distance','Distance pricing',['One way','Return trip'],data().settings.roundTrip ? 'Return trip' : 'One way') +
        amount('vatRate','VAT percentage',data().settings.vatRate),
      dispatch: () => pick('status','Dispatch stage',dispatchStages) + staff() + notes('notes','Dispatch notes or cancellation reason'),
      task: () => text('name','Repair task') + text('technician','Assigned technician') + optional('department','Department') +
        amount('hours','Estimated labour hours','1.00'),
      'complete-task': () => amount('hours','Actual labour hours') + staff('Completed by') + notes('notes','Work completed'),
      refund: () => amount('amount','Refund amount') + text('reference','Refund reference') + staff() + text('reason','Refund reason'),
      expense: () => pick('category','Expense category',['Labour cost','Third-party services','Materials','Travel','Other']) +
        amount('amount','Expense amount') + text('reference','Receipt or source reference'),
      reschedule: () => input('due_date','Revised target date',{type:'date'}) + text('reason','Internal reason') +
        notes('customerNote','Customer-visible explanation'),
      case: () => pick('category','Case type',['Enquiry','Complaint','Warranty','Additional damage','Delay','Insurance record']) +
        text('subject','Subject or reference') + staff() + notes('notes','Outcome and next action',true),
    };
    return configs[type]?.() || '';
  }

  function openOperation(type,key,ref) {
    const job = key ? jobFor(key) : null;
    const titles = {site:'Schedule a site visit',approval:'Record quotation decision',quote:ref ? 'Revise quotation' : 'Prepare quotation',
      part:'Add required part',receive:'Receive part',progress:'Record repair progress',payment:'Record payment',invoice:'Issue final invoice',
      quality:'Final quality inspection',handover:'Complete handover',supplier:'Add supplier',staff:'Add employee',product:'Add product',
      stock:'Adjust stock',service:'Add service',sale:'Process quick sale',settings:'Workshop settings',dispatch:'Update dispatch',task:'Assign repair task','complete-task':'Complete repair task',refund:'Record refund',expense:'Record job expense',reschedule:'Revise target date',case:'Log job case'};
    if (!titles[type]) return;
    if (type === 'site' && !data().vehicles.length) {
      showDialog('Add a vehicle first','<p class="sub">Create a customer and vehicle before scheduling a visit.</p>' +
        '<div class="actions"><button type="button" class="primary" data-go="customers">Open customers</button></div>');
      return;
    }
    showDialog(titles[type],'<form class="form-grid" data-operation="' + type + '" data-key="' + escape(key) + '" data-ref="' +
      escape(ref) + '">' + formFields(type,job,ref) + '<p class="notice wide" role="alert"></p><div class="actions">' +
      (job ? action('tab','Back',job.id,activeTab) : '<button type="button" class="secondary" data-close>Cancel</button>') +
      '<button type="submit" class="primary">Save</button></div></form>');
    dialog.classList.add('workflow-dialog');
  }

  function rowsForReports(filters={}) {
    return jobs().filter(job => {
      const intake = job.booking.intake_at.slice(0,10);
      const matchesText = [job.number,job.customer.name,job.vehicle.registration,job.booking.technician]
        .some(value => String(value ?? '').toLowerCase().includes((filters.search || '').toLowerCase()));
      return matchesText && (!filters.from || intake >= filters.from) && (!filters.to || intake <= filters.to);
    });
  }

  function reportBody(filters={}) {
    const rows = rowsForReports(filters);
    const sums = rows.reduce((totals,job) => ({
      invoices:totals.invoices + (job.invoice?.total || 0),
      payments:totals.payments + repairPayments(job),
      outstanding:totals.outstanding + outstanding(job),
      procurement:totals.procurement + procurementCost(job),
      expenses:totals.expenses + job.expenses.reduce((sum,item) => sum + item.amount,0),
    }),{invoices:0,payments:0,outstanding:0,procurement:0,expenses:0});
    return details([['Jobs',String(rows.length)],['Collected',String(rows.filter(job => job.status === 'Collected').length)],
      ['Repair invoices',money(sums.invoices)],['Repair payments',money(sums.payments)],
      ['Outstanding',money(sums.outstanding)],['Supplier parts cost',money(sums.procurement)],
      ['Other recorded expenses',money(sums.expenses)],
      ['Invoices less recorded expenses (incl. VAT)',money(sums.invoices - sums.expenses - sums.procurement)],
      ['Quick sales (all dates)',money(data().sales.reduce((sum,sale) => sum + sale.total,0))]]) +
      table(['Job','Customer','Vehicle','Technician','Intake','Status','Invoiced','Balance'],rows.map(job =>
        [refLink(job),escape(job.customer.name),escape(job.vehicle.registration),escape(job.booking.technician || '—'),
          escape(job.booking.intake_at.slice(0,10)),escape(job.status),money(job.invoice?.total),money(outstanding(job))]),'No matching jobs.');
  }

  function moduleBody(page) {
    const workspace = data();
    switch (page) {
      case 'sites':
        return table(['Job','Appointment','Site address','Technician','Dispatch','Travel'],jobs().filter(job => job.site).map(job => [
          refLink(job),timestamp(job.site.appointment),escape(job.site.address),escape(job.booking.technician || '—'),
          escape(job.site.status),money(job.site.fee),
        ]),'No site visits scheduled.');
      case 'catalog':
        return bar([action('service','Add service')]) + '<h2>Products</h2>' + table(['SKU','Product','Cost','Retail price','Stock',''],
          workspace.products.map(item => [escape(item.sku),escape(item.name),money(item.cost),money(item.price),item.stock,
            action('stock','Adjust stock','',item.id)]),'No products in stock.') +
          '<h2>Services</h2>' + table(['Service','Type','Standard fee'],workspace.services.map(item =>
            [escape(item.name),escape(item.category),money(item.price)]),'No services configured.');
      case 'sales':
        return table(['Reference','Customer','Vehicle','Date','Payment','Total',''],workspace.sales.map(item =>
          [escape(item.number),escape(item.customer),escape(item.vehicle || '—'),timestamp(item.at),escape(item.method),money(item.total),
            print('sale','Print receipt','',item.id)]),'No quick sales.');
      case 'suppliers':
        return table(['Supplier','Contact','Email','Phone','Category'],workspace.suppliers.map(item =>
          [escape(item.name),escape(item.contact || '—'),escape(item.email || '—'),escape(item.phone || '—'),escape(item.category || '—')]),'No suppliers added.');
      case 'calendar':
        return table(['Date','Job','Customer','Vehicle','Technician','Status'],jobs().filter(job => !closed(job) && (job.site || job.booking.due_date))
          .sort((a,b) => (a.site?.appointment || a.booking.due_date).localeCompare(b.site?.appointment || b.booking.due_date))
          .map(job => [escape(job.site?.appointment.replace('T',' ') || job.booking.due_date),refLink(job),escape(job.customer.name),
            escape(job.vehicle.registration),escape(job.booking.technician || '—'),escape(job.status)]),'No upcoming work scheduled.');
      case 'reports':
        return '<div class="report-filters"><label>From<input type="date" data-report="from"></label><label>To<input type="date" data-report="to"></label>' +
          '<label>Search<input type="search" data-report="search" placeholder="Job, customer, registration or technician"></label></div>' +
          bar([action('csv','Export CSV'),print('report','Print report')]) + '<div id="report-body">' + reportBody() + '</div>';
      case 'outbox':
        return '<p class="sub">These drafts are saved locally. Use your mail app to send a draft.</p>' +
          table(['Recipient','Subject','Created',''],workspace.outbox.map(item => [escape(item.recipient || 'No email on file'),
            escape(item.subject),timestamp(item.at),action('email','Preview draft','',item.id)]),'No email drafts.');
      case 'settings':
        return details([['Workshop name',workspace.settings.name],['Rate per km',money(workspace.settings.travelRate)],
          ['Minimum call-out fee',money(workspace.settings.minimumCallout)],['Distance',workspace.settings.roundTrip ? 'Return trip' : 'One way'],
          ['VAT',workspace.settings.vatRate + '%']]) + bar([action('staff','Add employee')]) + '<h2>Employees</h2>' +
          table(['Name','Role','Department','Skills'],workspace.staff.map(item =>
            [escape(item.name),escape(item.role),escape(item.department || '—'),escape(item.skills || '—')]),'No employees added.') +
          '<h2>Recent activity</h2>' + auditTable(workspace.activity.slice(0,30));
      default:
        return '';
    }
  }

  function renderModule(page) {
    if (!(page in modules)) return false;
    const primary = actions[page];
    main.innerHTML = '<div class="heading"><h1>' + modules[page] + '</h1>' +
      (primary ? action(primary[0],primary[1]).replace('class="secondary"','class="primary"') : '') + '</div>' +
      '<section class="panel workflow-panel">' + moduleBody(page) + '</section>';
    return true;
  }

  function exportCsv() {
    const header = ['Job','Customer','Registration','Technician','Intake','Status','Invoiced (ZAR)','Outstanding (ZAR)'];
    const records = rowsForReports(filterReports()).map(job => [job.number,job.customer.name,job.vehicle.registration,
      job.booking.technician || '',job.booking.intake_at.slice(0,10),job.status,(job.invoice?.total || 0) / 100,outstanding(job) / 100]);
    const encode = value => '"' + String(value).replace(/^[\s\u0000-\u001f]*[=+@-]/,prefix => "'" + prefix).replaceAll('"','""') + '"';
    const url = URL.createObjectURL(new Blob(['\uFEFF' + [header,...records].map(row => row.map(encode).join(',')).join('\r\n')],
      {type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'smart-workshop-report.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),2000);
  }

  function showPrint(kind,key,ref) {
    const job = key ? jobFor(key) : null;
    const jobInfo = job ? details([['Job card',job.number],['Customer',job.customer.name],['Vehicle',job.vehicle.registration]]) : '';
    let title;
    let content;
    switch (kind) {
      case 'intake':
        title = 'Vehicle intake · ' + job.booking.reference;
        content = jobInfo + details([['Reported damage',job.booking.damage],['Condition at intake',job.booking.condition],
          ['Items received',job.booking.accessories],['Intake date',timestamp(job.booking.intake_at)],['Technician',job.booking.technician],
          ['Customer acknowledgement',job.booking.acknowledged_by]]) + imageList(job.booking.intake_photos);
        break;
      case 'quote': {
        const quote = job.quotes.find(item => item.id === ref);
        title = 'Quotation · ' + quote.number;
        content = jobInfo + details([['Status',quote.status],['Valid until',quote.validUntil],['Terms',quote.terms],
          ['Change request',quote.change],['Total',money(quoteTotal(quote))]]) +
          lineTable(quote.lines) + (quote.decision ? details([['Decision by',quote.decision.customer],['Method',quote.decision.method],
            ['Approved lines',quote.lines.filter(line => line.approved).map(line => line.description).join(', ')]]) : '');
        break;
      }
      case 'invoice':
        title = 'Invoice · ' + job.invoice.number;
        content = jobInfo + lineTable(job.invoice.lines) + details([['Issued',timestamp(job.invoice.at)],['Total',money(job.invoice.total)],
          ['Parts credit',money(job.invoice.partsCredit)],['Repair payments',money(repairPayments(job))],['Balance due',money(outstanding(job))]]);
        break;
      case 'receipt': {
        const payment = job.payments.find(item => item.id === ref);
        title = 'Payment receipt · ' + payment.reference;
        content = jobInfo + details([['Date',timestamp(payment.at)],['Method',payment.method],['Allocation',payment.purpose],['Amount',money(payment.amount)]]);
        break;
      }
      case 'purchase': {
        const part = job.parts.find(item => item.id === ref);
        title = 'Purchase order · ' + (part.reference || job.number);
        const supplier = data().suppliers.find(item => item.id === part.supplierId);
        content = jobInfo + details([['Supplier',supplier?.name],['Item',part.name],['Quantity',String(part.quantity)],
          ['Unit cost',money(part.unit)],['Estimated total',money(part.unit * part.quantity)]]);
        break;
      }
      case 'handover':
        title = job.site ? 'Site visit service report' : 'Vehicle handover';
        content = jobInfo + details([['Date',timestamp(job.handover.at)],['Accepted by',job.handover.collector],
          ['Verification',job.handover.verification],['Items handed over',job.handover.items],['Customer acknowledgement',job.handover.signature],
          ['Quality inspector',job.quality.actor]]) + imageList(job.quality.photos);
        break;
      case 'sale': {
        const sale = data().sales.find(item => item.id === ref);
        title = 'Sales receipt · ' + sale.number;
        content = details([['Customer',sale.customer],['Date',timestamp(sale.at)],['Method',sale.method],['Total',money(sale.total)]]) + lineTable(sale.lines);
        break;
      }
      case 'report':
        title = 'Workshop report';
        content = reportBody(filterReports());
        break;
    }
    if (!title) return;
    showDialog(title,'<div class="print-document"><p class="sub">' + escape(data().settings.name) + '</p>' + content + '</div>' +
      bar([action('print-now','Print / Save as PDF'),...(job ? [action('tab','Back',job.id,activeTab)] : [])]));
    dialog.classList.add('workflow-dialog','printing');
  }

  function customerView(job) {
    showDialog('Customer preview · ' + job.number,'<p class="sub">Local preview of the information visible to the customer.</p>' +
      details([['Vehicle',job.vehicle.registration],['Status',job.status],['Target completion',job.booking.due_date],
        ['Balance due',job.invoice ? money(outstanding(job)) : 'No invoice issued']]) +
      table(['Quotation','Status','Total'],job.quotes.filter(quote => quote.status !== 'Superseded').map(quote =>
        [escape(quote.number),escape(quote.status),money(quoteTotal(quote))]),'No quotations.') +
      job.progress.filter(item => item.customerNote).map(item => '<article class="workflow-entry"><h3>' +
        escape(item.status) + '</h3><p>' + escape(item.customerNote) + '</p>' + imageList(item.photos) + '</article>').join('') +
      bar([action('tab','Back',job.id,'records')]));
  }

  function emailDraft(ref) {
    const draft = data().outbox.find(item => item.id === ref);
    const address = /^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(draft.recipient) ? draft.recipient : '';
    showDialog(draft.subject,details([['Recipient',draft.recipient],['Message',draft.message]]) + imageList(draft.photos) +
      '<a class="secondary" href="mailto:' + escape(address) + '?subject=' + encodeURIComponent(draft.subject) +
      '&amp;body=' + encodeURIComponent(draft.message) + '">Open in mail app</a>' +
      (draft.photos.length ? '<p class="sub">Attach the displayed photos in your mail app if needed.</p>' : ''));
  }

  document.addEventListener('click',event => {
    const button = event.target.closest('[data-op]');
    if (!button) return;
    const {op,key,ref} = button.dataset;
    if (op !== 'print-now') dialog.classList.remove('printing');
    if (op === 'workspace' || op === 'tab') jobWorkspace(jobFor(key),ref || 'quotes');
    else if (op === 'customer-view') customerView(jobFor(key));
    else if (op === 'email') emailDraft(ref);
    else if (op === 'csv') exportCsv();
    else if (op === 'print-now') window.print();
    else if (op.startsWith('print-')) showPrint(op.slice(6),key,ref);
    else if (op === 'add-line') {
      const editor = dialog.querySelector('.line-editor');
      editor.insertAdjacentHTML('beforeend',lineEditor(ref,{},editor.children.length + 1));
    } else if (op === 'remove-line') {
      const item = button.closest('fieldset');
      if (item.parentElement.children.length > 1) {
        const editor = item.parentElement;
        item.remove();
        [...editor.children].forEach((row,index) => {row.querySelector('legend').textContent = 'Line ' + (index + 1);});
      } else notify('Keep at least one line in the form.');
    } else openOperation(op,key,ref);
  });

  main.addEventListener('input',event => {
    if (event.target.hasAttribute('data-report')) main.querySelector('#report-body').innerHTML = reportBody(filterReports());
  });

  dialog.addEventListener('submit',async event => {
    const form = event.target;
    if (!form.dataset.operation) return;
    event.preventDefault();
    const {operation,key,ref} = form.dataset;
    const submit = form.querySelector('[type=submit]');
    const notice = form.querySelector('[role=alert]');
    submit.disabled = true;
    notice.textContent = '';
    try {
      const formData = new FormData(form);
      const values = Object.fromEntries([...formData].filter(([,value]) => typeof value === 'string')
        .map(([name,value]) => [name,value.trim()]));
      for (const control of form.querySelectorAll('[required]')) {
        if (control.type !== 'file' && !control.value.trim()) throw new Error('Fill in all required fields.');
      }
      values.selected = formData.getAll('selected');
      values.checks = formData.getAll('checks');
      values.quoteId = ref;
      values.partId = ref;
      values.taskId = ref;
      values.paymentId = ref;
      values.lines = [...form.querySelectorAll('.line-item')].map(row => ({
        description:row.querySelector('[name=lineDescription]').value.trim(),
        category:row.querySelector('[name=lineCategory]').value,
        qty:row.querySelector('[name=lineQty]').value,
        price:row.querySelector('[name=linePrice]')?.value,
      })).filter(line => line.description || Number(line.price) > 0);
      const files = formData.getAll('photos').filter(file => file.size > 0);
      if (files.length > 4) throw new Error('Attach up to four photos per update.');
      values.photos = await Promise.all(files.map(readPhoto));
      const saved = setupOperations(ui.read());
      const job = saved.jobs.find(item => item.id === key);
      if (operation === 'site') addSiteVisit(saved,values);
      else applyOperation(saved,job,operation,values);
      ui.commit(saved);
      if (job) jobWorkspace(jobFor(key),activeTab);
      else {
        dialog.close();
        ui.refresh();
      }
      notify('Saved.');
    } catch (error) {
      notice.textContent = error.name === 'QuotaExceededError' ? 'Browser storage is full. Use smaller photos or a separate workspace.' : error.message;
    } finally {
      submit.disabled = false;
    }
  });

  return {
    renderModule,
    enable() {
      const sidebar = document.querySelector('aside nav');
      const more = document.createElement('div');
      more.className = 'module-nav';
      more.innerHTML = Object.entries(modules).map(([key,label]) =>
        '<button type="button" data-page="' + key + '">' + label + '</button>').join('');
      sidebar.append(more);
    },
    jobButton(job) {
      return bar([action('workspace','Open repair workspace',job.id)]);
    },
    commitBooking(saved,job) {
      setupOperations(saved);
      const booking = saved.bookings.find(item => item.id === job.booking_id);
      const vehicle = saved.vehicles.find(item => item.id === booking.vehicle_id);
      const customer = saved.customers.find(item => item.id === vehicle.customer_id);
      saved.outbox.unshift({id:crypto.randomUUID(),jobId:job.id,reference:job.number,recipient:customer.email || '',
        subject:'Vehicle booking confirmed · ' + booking.reference,
        message:'Hello ' + customer.name + ',\n\nWe have booked in ' + vehicle.registration + '. Your repair reference is ' +
          job.number + '.\n\n' + saved.settings.name,photos:[],at:new Date().toISOString()});
    },
  };
}



