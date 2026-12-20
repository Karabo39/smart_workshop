import { createClient } from '@supabase/supabase-js';

type Values = Record<string, string | number | null>;

export function createBackend(url: string, key: string) {
  const client = createClient(url,key);
  let organization = '';

  async function rows(table: string, scope: string) {
    const result = [];
    const pageSize = 500;
    for (let start = 0; ; start += pageSize) {
      const {data,error} = await client.from(table).select('*').eq('organization_id',scope)
        .order('id').range(start,start + pageSize - 1);
      if (error) throw error;
      result.push(...data);
      if (data.length < pageSize) return result;
    }
  }

  async function load(scope: string) {
    const [customers,vehicles,bookings,jobs] = await Promise.all([
      rows('customers',scope),rows('vehicles',scope),rows('bookings',scope),rows('job_cards',scope),
    ]);
    // A booking created during the parallel reads may only appear in the newer result.
    const customerIds = new Set(customers.map(customer => customer.id));
    const visibleVehicles = vehicles.filter(vehicle => customerIds.has(vehicle.customer_id));
    const visibleVehicleIds = new Set(visibleVehicles.map(vehicle => vehicle.id));
    const visibleBookings = bookings.filter(booking => visibleVehicleIds.has(booking.vehicle_id));
    const visibleBookingIds = new Set(visibleBookings.map(booking => booking.id));
    organization = scope;
    return {customers, vehicles:visibleVehicles, bookings:visibleBookings,
      jobs:jobs.filter(job => visibleBookingIds.has(job.booking_id))};
  }

  async function createOrganization(name: string) {
    const {error} = await client.rpc('create_workshop',{workshop_name:name});
    if (error) throw error;
  }

  return {
    load,
    async session() {
      const {data,error} = await client.auth.getSession();
      if (error) throw error;
      return data.session;
    },
    async organizations() {
      const {data,error} = await client.from('organizations').select('id,name').order('name');
      if (error) throw error;
      return data;
    },
    async logout() {
      const {error} = await client.auth.signOut();
      if (error) throw error;
      organization = '';
    },
    async authenticate(kind: string, values: Values) {
      const email = String(values.email);
      const password = String(values.password);
      if (kind === 'organization') {
        await createOrganization(String(values.organization));
        return 'Workshop created.';
      }
      if (kind === 'register') {
        const {data,error} = await client.auth.signUp({email,password,options:{
          emailRedirectTo:window.location.origin,
          data:{requested_workshop_name:values.organization},
        }});
        if (error) throw error;
        if (!data.session) return 'Check your email to confirm your account, then create your workshop.';
        await createOrganization(String(values.organization));
        return 'Workshop created.';
      }
      const {error} = await client.auth.signInWithPassword({email,password});
      if (error) throw error;
    },
    async save(kind: string, id: string, values: Values) {
      const scope = organization;
      let result;
      switch (kind) {
        case 'customer':
          result = await client.from('customers').insert({...values,organization_id:scope});
          break;
        case 'vehicle':
          result = await client.from('vehicles').insert({...values,organization_id:scope,customer_id:id});
          break;
        case 'booking':
          result = await client.rpc('book_vehicle',{workshop_id:scope,intake:values});
          break;
        case 'job':
          result = await client.rpc('update_workshop_job',{workshop_id:scope,job_id:id,changes:values});
          break;
        default:
          throw new Error('Unknown workshop action.');
      }
      if (result.error) throw result.error;
      return load(scope);
    },
  };
}

