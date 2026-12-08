// A realistic "before and after" for the Load example button: the same order fetched from
// an API before and after a deploy. It shows every kind of change the tool detects.
export const EXAMPLE = {
  arrayKey: 'id',
  ignore: 'updated_at, meta.request_id',
  before: {
    data: {
      id: 'ord_8f2k1',
      status: 'pending',
      currency: 'NGN',
      total: 45500,
      customer: { id: 'cus_311', name: 'Amaka Obi', email: 'amaka@example.com', phone: '+2348012345678' },
      items: [
        { id: 'itm_1', name: 'Paracetamol 500mg', qty: 2, unit_price: 1500 },
        { id: 'itm_2', name: 'Blood pressure monitor', qty: 1, unit_price: 38000 },
        { id: 'itm_3', name: 'Vitamin C 1000mg', qty: 3, unit_price: 1500 },
      ],
      payment: { method: 'card', reference: 'PSK_77812', paid: false },
      updated_at: '2026-12-08T09:14:02Z',
    },
    meta: { request_id: 'req_a91c', api_version: '2026-10-01' },
  },
  after: {
    data: {
      id: 'ord_8f2k1',
      status: 'paid',
      currency: 'NGN',
      total: '47000',
      customer: { id: 'cus_311', name: 'Amaka Obi', email: 'amaka@example.com' },
      items: [
        { id: 'itm_2', name: 'Blood pressure monitor', qty: 1, unit_price: 38000 },
        { id: 'itm_1', name: 'Paracetamol 500mg', qty: 3, unit_price: 1500 },
        { id: 'itm_3', name: 'Vitamin C 1000mg', qty: 3, unit_price: 1500 },
        { id: 'itm_4', name: 'Delivery', qty: 1, unit_price: 0 },
      ],
      payment: { method: 'card', reference: 'PSK_77812', paid: true, paid_at: '2026-12-08T09:20:47Z' },
      updated_at: '2026-12-08T09:20:47Z',
    },
    meta: { request_id: 'req_f03d', api_version: '2026-12-01' },
  },
};
