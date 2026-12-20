import { setupOperations } from './operations.js';
import { createOperationsUI, readPhoto } from './operations-ui.js';

const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const feedback = document.querySelector('#feedback');
const live = window.workshopBackend;
const storageKey = 'smart-workshop-demo-v1';
const stages = ['Booked', 'Checked In', 'Awaiting Inspection', 'Inspection in Progress',
  'Awaiting Customer Approval', 'Approved', 'Work in Progress', 'Awaiting Parts',
  'Quality Check', 'Ready for Collection', 'Collected', 'Cancelled', 'On Hold'];
const demoStages = [...stages, 'Panel Beating Completed', 'Spray Painting In Progress', 'Assembly In Progress'];
const finalStages = ['Collected', 'Cancelled'];
const labels = {dashboard:'Workshop dashboard', customers:'Customers & vehicles', bookings:'Bookings & intake', jobs:'Job cards'};
const subtexts = {
  dashboard:'Keep track of vehicles, repairs and upcoming handovers.',
  customers:'Manage customer profiles and their vehicles.',
  bookings:'Capture vehicle condition and open a draft job card.',
  jobs:'Follow every repair from intake to collection.',
};
const actions = {dashboard:'New booking',customers:'Add customer',bookings:'New booking',jobs:'New booking'};
const kinds = {dashboard:'booking',customers:'customer',bookings:'booking',jobs:'booking'};
const id = () => crypto.randomUUID();
const dateOffset = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
};
const formatDate = (value) => value
  ? new Intl.DateTimeFormat('en-ZA', { day:'numeric', month:'short', year:'numeric' }).format(new Date(value.slice(0, 10) + 'T12:00:00'))
  : '—';
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const byId = (rows, key) => rows.find(row => row.id === key);
const vehicleName = vehicle => [vehicle.make, vehicle.model].join(' ');
const selectOptions = (values, selected) => values.map(value =>
  '<option' + (value === selected ? ' selected' : '') + '>' + escape(value) + '</option>').join('');

function sampleData() {
  const examples = [
    ['Thandi Mokoena', 'KX 42 NB GP', 'Toyota', 'Fortuner', 'Work in Progress', 'Rear bumper and tailgate damage', 2],
    ['Daniel Jacobs', 'JH 18 VM GP', 'Volkswagen', 'Polo', 'Awaiting Parts', 'Replace left front fender', 5],
    ['Nadia Patel', 'LP 75 TW GP', 'Ford', 'Ranger', 'Ready for Collection', 'Repair and respray passenger door', 0],
    ['Sipho Dlamini', 'KM 90 BR GP', 'Hyundai', 'Tucson', 'Awaiting Inspection', 'Inspect damage to front bumper', -1],
    ['Leah Daniels', 'LW 32 PG GP', 'Kia', 'Sportage', 'Awaiting Customer Approval', 'Rear quarter panel dent', 4],
  ];
  const data = {customers:[],vehicles:[],bookings:[],jobs:[]};
  examples.forEach(([name, registration, make, model, status, damage, due], index) => {
    const customer = {id:id(), name, type:'Individual'};
    const vehicle = {id:id(), customer_id:customer.id, registration, make, model};
    const booking = {
      id:id(), vehicle_id:vehicle.id, reference:'BK-' + dateOffset(0).slice(0,4) + '-' + String(index + 1).padStart(5,'0'),
      damage, due_date:dateOffset(due), intake_at:dateOffset(-index - 1),
    };
    data.customers.push(customer);
    data.vehicles.push(vehicle);
    data.bookings.push(booking);
    data.jobs.push({
      id:id(), booking_id:booking.id, number:booking.reference.replace('BK-', 'JC-'), status,
      confirmed:index < 3, notes:'',
    });
  });
  return data;
}

let data = {customers:[],vehicles:[],bookings:[],jobs:[]};
let page = 'dashboard';
let filter = '';
let messageTimer;
let suggestedWorkshop = "";

const notify = message => {
  feedback.textContent = message;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => {feedback.textContent = '';}, 3500);
};

function jobs() {
  return data.jobs.map(job => {
    const booking = byId(data.bookings, job.booking_id);
    const vehicle = byId(data.vehicles, booking.vehicle_id);
    return {...job, booking, vehicle, customer:byId(data.customers, vehicle.customer_id)};
  }).sort((a,b) => b.number.localeCompare(a.number));
}

function matches(job, status) {
  if (!status) return true;
  if (status === 'Active') return !finalStages.includes(job.status) && job.status !== 'On Hold';
  if (status === 'Overdue') return !finalStages.includes(job.status) && !!job.booking.due_date && job.booking.due_date < dateOffset(0);
  return job.status === status;
}

function heading() {
  return '<div class="heading"><div><h1>' + labels[page] + '</h1><p class="sub">' +
    subtexts[page] + '</p></div><button class="primary" data-form="' + kinds[page] +
    '">+ ' + actions[page] + '</button></div>';
}

const statusBadge = status => '<span class="status ' +
  (['Collected','Ready for Collection'].includes(status) ? 'done' : ['Awaiting Parts','On Hold','Awaiting Customer Approval'].includes(status) ? 'warm' : '') +
  '">' + escape(status) + '</span>';

function table(columns, rows, empty) {
  if (!rows.length) return '<p class="empty">' + empty + '</p>';
  return '<div class="table-wrap"><table><thead><tr>' + columns.map(column => '<th scope="col">' + column + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(cell => '<td>' + cell + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>';
}
const detailLink = (kind, key, label) =>
  '<button class="link" data-detail="' + kind + '" data-id="' + escape(key) + '">' + escape(label) + '</button>';

function jobTable(rows, intake = false) {
  return table([intake ? 'Booking' : 'Job card','Vehicle','Customer',intake ? 'Intake date' : 'Target date','Status'], rows.map(job => [
    detailLink('job',job.id,intake ? job.booking.reference : job.number) +
      (intake ? '' : '<small>' + (job.confirmed ? 'Confirmed' : 'Draft') + '</small>'),
    escape(vehicleName(job.vehicle)) + '<small>' + escape(job.vehicle.registration) + '</small>',
    escape(job.customer.name),
    formatDate(intake ? job.booking.intake_at : job.booking.due_date),
    statusBadge(job.status),
  ]), 'No matching records.');
}

function customerTable(search) {
  return table(['Customer','Contact','Vehicles',''], data.customers.map(customer => ({
    ...customer, vehicles:data.vehicles.filter(vehicle => vehicle.customer_id === customer.id),
  })).filter(customer => [customer.name, customer.email, customer.phone, ...customer.vehicles.map(vehicle => vehicle.registration)]
    .some(value => String(value ?? '').toLowerCase().includes(search))).map(customer => [
    detailLink('customer',customer.id,customer.name) + '<small>' + escape(customer.type) + '</small>',
    escape(customer.email || customer.phone || '—'),
    customer.vehicles.map(vehicle => escape(vehicle.registration)).join(', ') || '—',
    '<button class="link" data-form="vehicle" data-id="' + escape(customer.id) + '">Add vehicle</button>',
  ]), 'No matching customers.');
}

function renderRows() {
  const search = (document.querySelector('#search')?.value || '').trim().toLowerCase();
  const target = document.querySelector('#results');
  if (!target) return;
  target.innerHTML = page === 'customers' ? customerTable(search) : jobTable(jobs().filter(job =>
    matches(job, filter) && [job.number,job.booking.reference,vehicleName(job.vehicle),job.vehicle.registration,job.customer.name]
      .some(value => value.toLowerCase().includes(search))), page === 'bookings');
}

function render() {
  document.querySelectorAll('[data-page]').forEach(button => {
    if (button.dataset.page === page) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  if (operations?.renderModule(page)) return;
  if (page === 'dashboard') {
    const rows = jobs();
    const metrics = [['Active jobs','Active'],['Awaiting parts','Awaiting Parts'],['Ready for collection','Ready for Collection'],['Overdue','Overdue']];
    main.innerHTML = heading() + '<div class="metrics">' + metrics.map(([label,status]) =>
      '<button class="metric" data-filter="' + status + '"><span>' + label + '</span><strong>' +
      rows.filter(job => matches(job, status)).length + '</strong></button>').join('') +
      '</div><section class="panel"><div class="section-heading"><h2>Recent job cards</h2><button class="link" data-go="jobs">View all job cards →</button></div>' +
      jobTable(rows.slice(0,8)) + '</section>';
    return;
  }
  main.innerHTML = heading() + '<section class="panel"><div class="filters"><input id="search" type="search" aria-label="Search records" placeholder="' +
    (page === 'customers' ? 'Search name, contact or registration' : 'Search reference, vehicle or customer') + '">' +
    (page === 'customers' ? '' : '<select id="filter" aria-label="Filter by status"><option value="">All statuses</option>' +
      selectOptions(['Active','Overdue', ...(live ? stages : demoStages)],filter) + '</select>') +
    '</div><div id="results"></div></section>';
  renderRows();
}

const fields = {
  customer:[['name','Customer name','text',true],['type','Customer type',['Individual','Business','Fleet']],['email','Email','email'],
    ['phone','Mobile number','tel'],['company','Company name','text'],['address','Address','textarea']],
  vehicle:[['registration','Registration number','text',true],['vin','VIN / chassis number','text'],['make','Make','text',true],['model','Model','text',true],
    ['year','Year','number'],['colour','Colour','text']],
  booking:[['vehicle_id','Customer and vehicle','vehicles',true],['technician','Assigned technician','text'],
    ['due_date','Expected completion','date'],['mileage','Mileage (km)','number'],['fuel','Fuel level',['','Empty','¼','½','¾','Full']],
    ['damage','Reported damage / repair request','textarea',true],['condition','Pre-existing damage and condition','textarea'],
    ['accessories','Keys, items and accessories received','textarea'],
    ...(!live ? [['acknowledged_by','Customer acknowledgement (type full name)','text'],['intake_photos','Intake photos (up to 4)','photos']] : [])],
  job:[['status','Status','statuses',true],['notes','Internal workshop notes','textarea'],['cancellation_reason','Cancellation reason','textarea']],
  register:[['organization','Workshop name','text',true],['email','Email','email',true],['password','Password','password',true]],
  login:[['email','Email','email',true],['password','Password','password',true]],
  organization:[['organization','Workshop name','text',true]],
};

function field([name,label,kind,required], value, record) {
  const attributes = ' name="' + name + '" aria-labelledby="field-' + name + '"' + (required ? ' required' : '');
  let control;
  if (Array.isArray(kind)) control = '<select' + attributes + '>' + selectOptions(kind,value) + '</select>';
  else if (kind === 'vehicles') control = '<select' + attributes + '><option value="">Choose a vehicle</option>' +
    data.vehicles.map(vehicle => '<option value="' + escape(vehicle.id) + '">' +
      escape(byId(data.customers,vehicle.customer_id).name + ' · ' + vehicle.registration + ' · ' + vehicleName(vehicle)) + '</option>').join('') + '</select>';
  else if (kind === 'statuses') {
    const allowed = record.confirmed ? (live ? stages : demoStages).filter(stage =>
      !['Collected','Ready for Collection','Quality Check'].includes(stage) || stage === record.status)
      : ['Booked','Checked In','Awaiting Inspection','Inspection in Progress','Awaiting Customer Approval','On Hold','Cancelled'];
    control = '<select' + attributes + (finalStages.includes(record.status) ? ' disabled' : '') + '>' + selectOptions(allowed,value) + '</select>';
  } else if (kind === 'photos') control = '<input type="file"' + attributes + ' accept="image/jpeg,image/png,image/webp" multiple>';
  else if (kind === 'textarea') control = '<textarea' + attributes + ' maxlength="3000">' + escape(value) + '</textarea>';
  else control = '<input type="' + kind + '"' + attributes + ' value="' + escape(value) + '"' +
    (kind === 'number' ? ' min="' + (name === 'year' ? '1886' : '0') + '" max="' + (name === 'year' ? '2100' : '9999999') + '"' :
      kind === 'password' ? ' minlength="8" maxlength="128" autocomplete="current-password"' : ' maxlength="240"') + '>';
  return '<label' + (kind === 'textarea' || kind === 'vehicles' || kind === 'photos' ? ' class="wide"' : '') + '><span id="field-' + name + '">' + label + '</span>' + control + '</label>';
}

function showDialog(title, body) {
  dialog.classList.remove('workflow-dialog','printing');
  dialog.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + escape(title) +
    '</h2><button class="secondary" data-close aria-label="Close dialog">✕</button></div>' + body;
  if (!dialog.open) dialog.showModal();
}

const details = rows => '<dl class="details">' + rows.map(([label,value]) =>
  '<div><dt>' + escape(label) + '</dt><dd>' + escape(value || '—') + '</dd></div>').join('') + '</dl>';

function openForm(kind, key) {
  if (kind === 'booking' && !data.vehicles.length) {
    showDialog('Add a vehicle first','<p class="sub">A booking needs a customer and vehicle.</p><div class="actions"><button class="primary" data-go="customers">Open customers</button></div>');
    return;
  }
  const job = kind === 'job' ? jobs().find(item => item.id === key) : null;
  const titles = {customer:'Add customer',vehicle:'Add vehicle',booking:'New booking',
    login:'Sign in',register:'Register a workshop',organization:'Create a workshop'};
  const title = job ? job.number : titles[kind];
  const info = job ? details([['Vehicle',vehicleName(job.vehicle) + ' · ' + job.vehicle.registration],
    ['Customer',job.customer.name],['Booking',job.booking.reference],['Job card',job.confirmed ? 'Confirmed' : 'Draft'],
    ['Expected completion',formatDate(job.booking.due_date)],['Technician',job.booking.technician],
    ['Reported damage',job.booking.damage],['Pre-existing condition',job.booking.condition],
    ['Mileage',job.booking.mileage == null ? '' : String(job.booking.mileage) + ' km'],
    ['Fuel',job.booking.fuel],['Items received',job.booking.accessories]]) : '';
  showDialog(title, info + (job && operations ? operations.jobButton(job) : '') + '<form class="form-grid" data-save="' + kind + '" data-id="' + escape(key) + '">' +
    fields[kind].map(definition => field(definition,kind === "organization" ? suggestedWorkshop : job?.[definition[0]],job)).join('') +
    '<p class="notice wide" role="alert"></p><div class="actions"><button class="secondary" type="button" data-close>Cancel</button><button class="primary" type="submit">' +
    ({booking:'Create booking & draft job card', login:'Sign in', register:'Register',organization:'Create workshop'}[kind] || 'Save') +
    '</button></div></form>');
}

function openCustomer(key) {
  const customer = byId(data.customers,key);
  const vehicles = data.vehicles.filter(vehicle => vehicle.customer_id === key);
  showDialog(customer.name, details([['Customer type',customer.type],['Company',customer.company],['Email',customer.email],['Mobile',customer.phone],['Address',customer.address]]) +
    '<h2>Vehicles</h2>' + table(['Registration','Vehicle','VIN'],vehicles.map(vehicle =>
      [escape(vehicle.registration),escape(vehicleName(vehicle)),escape(vehicle.vin || '—')]),'No vehicles yet.') +
    '<div class="actions"><button class="primary" data-form="vehicle" data-id="' + escape(key) + '">Add vehicle</button></div>' +
    '<h2>Repair history</h2>' + jobTable(jobs().filter(job => job.customer.id === key)));
}

function saveDemo(kind, key, values) {
  const saved = setupOperations(JSON.parse(localStorage.getItem(storageKey)));
  if (kind === 'customer') saved.customers.push({id:id(),...values});
  if (kind === 'vehicle') {
    if (saved.vehicles.some(vehicle => vehicle.registration === values.registration)) throw new Error('This registration is already in the workshop.');
    saved.vehicles.push({id:id(),customer_id:key,...values});
  }
  if (kind === 'booking') {
    const stamp = dateOffset(0).slice(0,4) + '-' + String(saved.bookings.length + 1).padStart(5,'0');
    const booking = {id:id(),reference:'BK-' + stamp,intake_at:new Date().toISOString(),...values};
    saved.bookings.push(booking);
    const job = {id:id(),booking_id:booking.id,number:'JC-' + stamp,status:'Checked In',confirmed:false,notes:''};
    saved.jobs.push(job);
    operations.commitBooking(saved,job);
  }
  if (kind === 'job') {
    const job = byId(saved.jobs,key);
    if (values.status && values.status !== job.status) {
      if (finalStages.includes(job.status) || ['Ready for Collection','Collected','Quality Check'].includes(values.status)) {
        throw new Error('Use the repair workspace for inspection and handover.');
      }
      if (values.status === 'Work in Progress' && job.parts.some(part => part.received < part.quantity)) {
        throw new Error('Receive the required parts before starting repair work.');
      }
      saved.activity.unshift({job:job.number,action:'Status changed from ' + job.status + ' to ' + values.status,
        actor:saved.settings.name,at:new Date().toISOString()});
    }
    Object.assign(job,values);
  }
  localStorage.setItem(storageKey,JSON.stringify(saved));
  data = saved;
}

function navigate(next, status = '') {
  page = next;
  filter = status;
  if (dialog.open) dialog.close();
  render();
  main.focus();
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  const action = button.dataset;
  if ('close' in action) dialog.close();
  if (action.page || action.go) navigate(action.page || action.go);
  if (action.filter) navigate('jobs',action.filter);
  if (action.form) openForm(action.form,action.id);
  if (action.detail === 'customer') openCustomer(action.id);
  if (action.detail === 'job') openForm('job',action.id);
  if ('logout' in action) {
    try { await live.logout(); await initialize(); }
    catch (error) { notify(error.message); }
  }
});
document.addEventListener('input', event => {if (event.target.id === 'search') renderRows();});
document.addEventListener('change', async event => {
  if (event.target.id === 'filter') {
    filter = event.target.value;
    renderRows();
  }
  if (event.target.id === 'organization-select') {
    try {
      data = await live.load(event.target.value);
      navigate('dashboard');
    } catch (error) { notify(error.message); }
  }
});
dialog.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const {save:kind,id:key} = form.dataset;
  if (!kind) return;
  const formData = new FormData(form);
  const values = Object.fromEntries([...formData].filter(([,value]) => typeof value === 'string').map(([name,value]) => [name,name === 'password' ? value : value.trim()]));
  const submit = form.querySelector('[type=submit]');
  const notice = form.querySelector('[role=alert]');
  submit.disabled = true;
  notice.textContent = '';
  try {
    for (const input of form.querySelectorAll('[required]:not(:disabled)')) {
      if (!values[input.name]) throw new Error('Complete the required fields.');
    }
    if (kind === 'vehicle') values.registration = values.registration.replace(/\s+/g,' ').toUpperCase();
    for (const name of ['year','mileage','due_date']) {
      if (values[name] === '') values[name] = null;
      else if (name !== 'due_date' && name in values) values[name] = Number(values[name]);
    }
    if (kind === 'job' && values.status === 'Cancelled' && !values.cancellation_reason) throw new Error('Enter a reason to cancel this job.');
    if (kind === 'register' || kind === 'login' || kind === 'organization') {
      const message = await live.authenticate(kind, values);
      dialog.close();
      await initialize();
      if (message) notify(message);
      return;
    }
    if (!live && kind === 'booking') {
      const files = formData.getAll('intake_photos').filter(file => file.size > 0);
      if (files.length > 4) throw new Error('Attach up to four intake photos.');
      values.intake_photos = await Promise.all(files.map(readPhoto));
    }
    if (live) data = await live.save(kind,key,values);
    else saveDemo(kind,key,values);
    dialog.close();
    navigate({customer:'customers',vehicle:'customers',booking:'bookings',job:'jobs'}[kind]);
    notify(kind === 'booking' ? 'Booking and draft job card created.' : 'Saved.');
  } catch (error) {
    notice.textContent = error.name === 'QuotaExceededError' ? 'Browser storage is full. Use smaller photos.' : error.message;
  } finally {
    submit.disabled = false;
  }
});

async function initialize() {
  if (!live) {
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey,JSON.stringify(sampleData()));
    data = setupOperations(JSON.parse(localStorage.getItem(storageKey)));
    operations.enable();
    render();
    return;
  }
  const toolbar = document.querySelector('header');
  const nav = document.querySelector('nav');
  const workspace = document.querySelector('.workspace');
  nav.hidden = true;
  workspace.hidden = true;
  toolbar.innerHTML = '<span>Workshop operations</span>';
  const session = await live.session();
  if (!session) {
    main.innerHTML = '<div class="heading"><div><h1>Smart Workshop</h1><p class="sub">Sign in to manage your workshop.</p></div></div>' +
      '<button class="primary" data-form="login">Sign in</button> <button class="secondary" data-form="register">Register a workshop</button>';
    return;
  }
  suggestedWorkshop = session.user.user_metadata?.requested_workshop_name || "";
  const organizations = await live.organizations();
  toolbar.insertAdjacentHTML('beforeend','<button class="secondary" data-logout>Sign out</button>');
  if (!organizations.length) {
    main.innerHTML = '<div class="heading"><h1>Set up your workshop</h1><button class="primary" data-form="organization">Create workshop</button></div>';
    return;
  }
  data = await live.load(organizations[0].id);
  nav.hidden = false;
  if (organizations.length > 1) {
    toolbar.insertAdjacentHTML('beforeend','<select id="organization-select" aria-label="Workshop">' +
      organizations.map(org => '<option value="' + escape(org.id) + '">' + escape(org.name) + '</option>').join('') + '</select>');
  } else toolbar.insertAdjacentHTML('beforeend','<span>' + escape(organizations[0].name) + '</span>');
  navigate('dashboard');
}
const operations = live ? null : createOperationsUI({
  main,dialog,escape,details,table,showDialog,notify,getData:() => data,getJobs:jobs,refresh:render,
  read:() => JSON.parse(localStorage.getItem(storageKey)),
  commit:saved => {
    localStorage.setItem(storageKey,JSON.stringify(saved));
    data = saved;
  },
});

initialize().catch(error => {
  main.innerHTML = '<h1>Workshop unavailable</h1><p class="sub">' + escape(error.message) + '</p>';
});





