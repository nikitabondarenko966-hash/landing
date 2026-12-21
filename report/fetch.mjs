import fs from 'fs';
const T = process.env.META_TOKEN, ACC = process.env.AD_ACCOUNT, F = (process.env.CAMPAIGN_FILTER || '').toLowerCase();
const OUT = process.env.OUT ? new URL('file://' + require_path(process.env.OUT)) : new URL('./data.json', import.meta.url);
function require_path(p){ return p.startsWith('/') ? p : process.cwd() + '/' + p; }
function fail(m){ console.error(m); let prev = {}; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) {} const out = prev.periods ? { ...prev, error: m, errorAt: new Date().toISOString() } : { updated: new Date().toISOString(), error: m }; fs.writeFileSync(OUT, JSON.stringify(out)); process.exit(0); }
if (!T) fail('Нет META_TOKEN в секретах GitHub');
const LEAD = ['offsite_conversion.fb_pixel_lead', 'lead', 'onsite_web_lead', 'leadgen_grouped', 'onsite_conversion.messaging_conversation_started_7d'];
const PRESETS = { today: 'Сегодня', yesterday: 'Вчера', last_7d: '7 дней', last_30d: '30 дней', maximum: 'Всё время' };
const DAYS = { last_7d: 6, last_30d: 29 };
const ymd = d => d.toISOString().slice(0, 10);
async function get(url) {
  const r = await fetch(url); const j = await r.json();
  if (j.error) throw new Error(j.error.message); return j;
}
async function insights(preset) {
  const p = new URLSearchParams({ level: 'ad', limit: '500', access_token: T,
    fields: 'campaign_name,adset_name,ad_name,ad_id,spend,impressions,inline_link_clicks,actions,account_currency' });
  if (DAYS[preset]) { const u = new Date(Date.now() + 3 * 3600e3), f = new Date(u - DAYS[preset] * 864e5); p.set('time_range', JSON.stringify({ since: ymd(f), until: ymd(u) })); } else p.set('date_preset', preset);
  let url = `https://graph.facebook.com/v27.0/act_${ACC}/insights?${p}`, out = [];
  while (url) { const j = await get(url); out.push(...j.data); url = j.paging && j.paging.next; }
  return out.filter(r => !F || (r.campaign_name || '').toLowerCase().includes(F)).map(r => {
    const leads = (r.actions || []).filter(a => LEAD.includes(a.action_type)).reduce((m, a) => Math.max(m, +a.value), 0);
    return { campaign: r.campaign_name, adset: r.adset_name, ad: r.ad_name, ad_id: r.ad_id, spend: +r.spend || 0, impressions: +r.impressions || 0, clicks: +r.inline_link_clicks || 0, leads, cur: r.account_currency };
  });
}
async function statuses() {
  const p = new URLSearchParams({ limit: '500', access_token: T, fields: 'id,name,effective_status,campaign{name},adset{name,start_time},creative{thumbnail_url}' });
  let url = `https://graph.facebook.com/v27.0/act_${ACC}/ads?${p}`, out = [];
  while (url) { const j = await get(url); out.push(...j.data); url = j.paging && j.paging.next; }
  return out.filter(a => !F || ((a.campaign && a.campaign.name) || '').toLowerCase().includes(F)).map(a => ({
    ad: a.name, ad_id: a.id, thumb: a.creative && a.creative.thumbnail_url, campaign: a.campaign && a.campaign.name, status: a.effective_status,
    start: a.adset && a.adset.start_time }));
}
const data = { updated: new Date().toISOString(), account: ACC, filter: F, periods: {} };
try { for (const [k, label] of Object.entries(PRESETS)) { data.periods[k] = { label, rows: await insights(k) }; console.log(k, data.periods[k].rows.length, 'объявлений'); } data.ads = await statuses(); if (process.env.DAILY) { const u = new Date(Date.now() + 5 * 3600e3), f = new Date(u - 29 * 864e5); const q = new URLSearchParams({ level: 'account', time_increment: '1', limit: '100', access_token: T, fields: 'spend,impressions,reach,inline_link_clicks,actions', time_range: JSON.stringify({ since: ymd(f), until: ymd(u) }) }); const j = await get(`https://graph.facebook.com/v27.0/act_${ACC}/insights?${q}`); data.daily = j.data.map(r => ({ d: r.date_start, spend: +r.spend || 0, impressions: +r.impressions || 0, reach: +r.reach || 0, clicks: +r.inline_link_clicks || 0, leads: (r.actions || []).filter(a => LEAD.includes(a.action_type) || a.action_type.startsWith('onsite_conversion.messaging_conversation_started')).reduce((m, a) => Math.max(m, +a.value), 0) })); } console.log('ads', data.ads.length); } catch (e) { fail('Meta API: ' + e.message); }
fs.writeFileSync(OUT, JSON.stringify(data, null, 1));
