// Read-only projection; never changes order status or payment evidence.
export function launchOrderState(order){
 if(order.is_test===true)return 'test';
 if(order.status==='cancelled')return 'cancelled';
 if(order.status==='requested')return 'requested';
 if(order.status!=='confirmed')return 'unknown';
 if(order.fulfillment_stage==='delivered')return order.payment_status==='verified'?'completed':'payment_review';
 if(['awaiting_packing','packing','packed','dispatched'].includes(order.fulfillment_stage))return order.fulfillment_stage;
 return 'unknown';
}
