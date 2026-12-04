import test from 'node:test';
import assert from 'node:assert/strict';
import {launchOrderState} from '../lib/launch-order-state.mjs';
const cases=[["requested","awaiting_packing","pending",false,"requested"],["confirmed","awaiting_packing","pending",false,"awaiting_packing"],["confirmed","packing","pending",false,"packing"],["confirmed","packed","pending",false,"packed"],["confirmed","dispatched","pending",false,"dispatched"],["confirmed","delivered","verified",false,"completed"],["confirmed","delivered","pending",false,"payment_review"],["cancelled","delivered","verified",false,"cancelled"],["confirmed","delivered","verified",true,"test"],["confirmed","unexpected","verified",false,"unknown"]];
for(const [status,fulfillment_stage,payment_status,is_test,expected] of cases)test('launch state '+expected,()=>assert.equal(launchOrderState({status,fulfillment_stage,payment_status,is_test}),expected));
