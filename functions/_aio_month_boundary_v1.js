// All FREE quotas roll at midnight on the first day in Europe/Warsaw.
export const FREE_MONTHLY_LIMIT=3;
export const FREE_MONTH_POLICY='calendar_month_warsaw';
const zone='Europe/Warsaw';
const ym=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'numeric'});
const offset=new Intl.DateTimeFormat('en-GB',{timeZone:zone,timeZoneName:'shortOffset'});
function midnight(year,month){
  const wall=Date.UTC(year,month,1);
  // Warsaw has no UTC-offset transitions at the start of any modern month.
  const label=offset.formatToParts(wall).find(x=>x.type==='timeZoneName')?.value;
  const m=/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(label||'');
  if(!m&&label!=='GMT')throw new Error('Nieznana strefa limitu pobierania.');
  return wall-(m?(m[1]==='-'?-1:1)*(Number(m[2])*60+Number(m[3]||0))*60000:0);
}
export function quotaMonth(now=Date.now()){
  const parts=ym.formatToParts(now);
  const y=Number(parts.find(x=>x.type==='year').value);
  const m=Number(parts.find(x=>x.type==='month').value)-1;
  return {start:midnight(y,m),end:midnight(y,m+1)};
}
export function nextCalendarMonth(now){return quotaMonth(now).end;}
