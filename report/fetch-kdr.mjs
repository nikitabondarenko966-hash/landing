// Выгрузка для /kdr-report/: только кампании KDR, разбивка по дням и объявлениям.
// В кабинете есть старые кампании других клиентов, поэтому берём лишь те, чьё название начинается с «kdr» / «кдр».
import fs from 'fs';
const T = process.env.META_TOKEN, ACC = process.env.AD_ACCOUNT, OUT = process.env.OUT, SINCE = process.env.SINCE;
const isKdr = name => /^\s*(kdr|кдр)/i.test(name || '');
const LEAD = ['offsite_conversion.fb_pixel_lead', 'lead', 'onsite_web_lead', 'leadgen_grouped', 'onsite_conversion.messaging_conversation_started_7d'];
const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
async function all(path, params) {
  let url = `https://graph.facebook.com/v27.0/act_${ACC}/${path}?${new URLSearchParams({ limit: '500', access_token: T, ...params })}`, out = [];
  while (url) { const j = await (await fetch(url)).json(); if (j.error) throw new Error(j.error.message); out.push(...j.data); url = j.paging && j.paging.next; }
  return out;
}
let data;
try {
  if (!T) throw new Error('нет токена');
  const rows = await all('insights', { level: 'ad', time_increment: '1', time_range: JSON.stringify({ since: SINCE, until: ymd(new Date()) }),
    fields: 'campaign_name,ad_name,ad_id,spend,impressions,inline_link_clicks,actions' });
  const ads = await all('ads', { fields: 'id,effective_status,campaign{name},creative{thumbnail_url}' });
  data = { updated: new Date().toISOString(),
    days: rows.filter(r => isKdr(r.campaign_name)).map(r => ({ d: r.date_start, ad_id: r.ad_id, ad: r.ad_name, campaign: r.campaign_name,
      spend: +r.spend || 0, impressions: +r.impressions || 0, clicks: +r.inline_link_clicks || 0,
      leads: (r.actions || []).filter(a => LEAD.includes(a.action_type)).reduce((m, a) => Math.max(m, +a.value), 0) })).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0),
    ads: ads.filter(a => a.campaign && isKdr(a.campaign.name)).map(a => ({ ad_id: a.id, status: a.effective_status, thumb: a.creative && a.creative.thumbnail_url })) };
  console.log('строк', data.days.length, 'объявлений', data.ads.length);
} catch (e) {
  console.error('Meta API: ' + e.message);
  // Прошлые данные сохраняем, только если они уже в новом формате (без чужих кампаний).
  let prev = {}; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (x) {}
  data = { ...(prev.days ? prev : { updated: new Date().toISOString() }), error: 'Meta API: ' + e.message, errorAt: new Date().toISOString() };
}
fs.writeFileSync(OUT, JSON.stringify(data));
