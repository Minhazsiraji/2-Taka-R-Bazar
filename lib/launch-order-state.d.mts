export type LaunchOrderState='test'|'cancelled'|'requested'|'unknown'|'completed'|'payment_review'|'awaiting_packing'|'packing'|'packed'|'dispatched';
export function launchOrderState(order:{status:string;fulfillment_stage:string|null;payment_status:string|null;is_test?:boolean|null}):LaunchOrderState;
