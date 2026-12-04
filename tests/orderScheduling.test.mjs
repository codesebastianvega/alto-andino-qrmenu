import test from 'node:test';
import assert from 'node:assert/strict';
import { colombiaDateTime, scheduledOrderTimestamp, scheduledServiceError, scheduledServiceSlots } from '../src/utils/orderScheduling.js';
import { getFulfillmentModes } from '../src/constants/businessTypes.js';
import { getOrderTiming } from '../src/utils/orderTiming.js';

const friday = [{day_of_week:5,open_time:'12:00',close_time:'20:00'}];
const morning = Date.parse('2026-12-04T14:00:00Z'); // 9 AM Colombia
test('a preorder placed before opening can select noon, but not a closed service time',()=>{
 const options={hours:friday,now:morning};
 assert.equal(scheduledServiceError('2026-12-04T12:00',options),'');
 assert.match(scheduledServiceError('2026-12-04T11:30',options),/atención/);
 assert.match(scheduledServiceError('2026-12-04T20:00',options),/atención/);
 assert.equal(scheduledServiceSlots(options)[0].value,'2026-12-04T12:00');
});
test('closed days and location overrides are respected by recommended slots',()=>{
 const hours=[...friday,{day_of_week:5,location_id:'main',is_closed:true},{day_of_week:6,open_time:'13:00',close_time:'18:00'}];
 assert.equal(scheduledServiceSlots({hours,locationId:'main',now:morning})[0].value,'2026-12-05T13:00');
 assert.equal(scheduledServiceSlots({hours,locationId:'other',now:morning})[0].value,'2026-12-04T12:00');
});
test('future service time validates all product days, start and end times',()=>{
 const options={hours:friday,now:morning,products:[{name:'Almuerzo',schedule_info:{allowedDays:[5],available_from:'13:00',available_to:'15:00'}}]};
 assert.match(scheduledServiceError('2026-12-04T12:30',options),/Almuerzo/);
 assert.equal(scheduledServiceError('2026-12-04T13:00',options),'');
 assert.match(scheduledServiceError('2026-12-04T15:30',options),/Almuerzo/);
 assert.equal(scheduledServiceSlots(options)[0].value,'2026-12-04T13:00');
});
test('overnight shifts accept the previous opening day after midnight',()=>{
 const hours=[{day_of_week:5,open_time:'18:00',close_time:'02:00'},{day_of_week:6,is_closed:true}];
 assert.equal(scheduledServiceError('2026-12-05T01:30',{hours,now:morning}),'');
 assert.match(scheduledServiceError('2026-12-05T02:00',{hours,now:morning}),/atención/);
});
test('past times are rejected and fully closed calendars offer no invented slots',()=>{
 assert.match(scheduledServiceError('2026-12-04T08:00',{now:morning}),/futura/);
 assert.deepEqual(scheduledServiceSlots({hours:Array.from({length:7},(_,day_of_week)=>({day_of_week,is_closed:true})),now:morning}),[]);
});

test('appointment uses Colombia time independently of device timezone and crosses midnight', () => {
  assert.equal(scheduledOrderTimestamp('2026-11-17T23:30'), '2026-11-18T04:30:00.000Z');
  assert.equal(colombiaDateTime(Date.parse('2026-11-18T04:30:00Z')), '2026-11-17T23:30');
  assert.equal(scheduledOrderTimestamp(''), null);
  assert.equal(scheduledOrderTimestamp('invalid'), null);
});

test('location overrides business defaults, including pickup for dark kitchens', () => {
  const settings = { business_type: 'dark_kitchen' };
  const enabled = getFulfillmentModes(settings, { operational_modes: ['delivery', 'takeaway', 'scheduled'] });
  assert.equal(enabled.takeaway, true);
  assert.equal(enabled.dine_in, false);
  assert.equal(enabled.scheduled, true);
  const pickupOnly = getFulfillmentModes(settings, { operational_modes: ['takeaway'] });
  assert.equal(pickupOnly.delivery, false);
  assert.equal(pickupOnly.scheduled, false);
});

test('scheduled delivery and pickup remain pending without operational delay', () => {
  for (const fulfillment_type of ['delivery', 'takeaway']) {
    const timing = getOrderTiming({ fulfillment_type, status: 'new', created_at: '2026-11-17T15:00:00Z', scheduled_time: scheduledOrderTimestamp('2026-11-17T13:00') }, Date.parse('2026-11-17T17:00:00Z'));
    assert.equal(timing.current.key, 'scheduled');
    assert.equal(timing.operationalTotalMs, 0);
  }
});
