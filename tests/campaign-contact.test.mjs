import test from 'node:test'
import assert from 'node:assert/strict'
import {validCampaignName,validCampaignPhone} from '../lib/campaign-contact.mjs'
test('campaign names reject short, numbers and punctuation-only',()=>{for(const name of ['min','1234','AB  ','....','A-B','John1',''])assert.equal(validCampaignName(name),false,name);for(const name of ['John','Md Rahim','মিনহাজ','মোঃ রহিম'.replace('ঃ','হ')])assert.equal(validCampaignName(name),true,name)})
test('campaign mobile is exactly 11 Bangladesh digits with valid prefix',()=>{for(const n of ['017123456789','0171234567','01212345678','01712abc678','+8801712345678',''])assert.equal(validCampaignPhone(n),false,n);for(const n of ['01312345678','01712345678','01912345678'])assert.equal(validCampaignPhone(n),true,n)})
