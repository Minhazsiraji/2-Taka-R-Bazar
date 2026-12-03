import test from 'node:test'
import assert from 'node:assert/strict'
import {campaignDistricts,formatCampaignAddress} from '../lib/campaign-address.mjs'
test('64 unique districts with area dropdowns',()=>{assert.equal(campaignDistricts.length,64);assert.equal(new Set(campaignDistricts.map(d=>d.name)).size,64);assert.ok(campaignDistricts.every(d=>d.areas.length>0))})
test('Dhaka city, Savar, Ashulia and other districts classified',()=>{for(const [d,a,z] of [['Dhaka','Gulshan','Dhaka City'],['Dhaka','Savar','Outside Dhaka City'],['Dhaka','Ashulia','Outside Dhaka City']])assert.ok(formatCampaignAddress(d,a,'House 12 Road 4').startsWith('['+z));const other=campaignDistricts.find(d=>d.name!=='Dhaka');assert.ok(formatCampaignAddress(other.name,other.areas[0].name,'House 12 Road 4').startsWith('[Outside Dhaka City]'))})
test('rejects invalid or tampered addresses',()=>{assert.equal(formatCampaignAddress('Dhaka','invalid','House 12 Road 4'),null);assert.equal(formatCampaignAddress('Dhaka','Gulshan','short'),null);assert.equal(formatCampaignAddress('Dhaka','Gulshan','x'.repeat(251)),null);assert.equal(formatCampaignAddress('Dhaka','Gulshan','House 12\nRoad 4'),null)})
