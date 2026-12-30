(function(root){
'use strict';
const normalizeSearch = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/gi,'oe').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const fmt=(v,d=0)=>finite(v)?(Math.abs(v)<.5*Math.pow(10,-d)?0:v).toLocaleString('fr-FR',{maximumFractionDigits:d,minimumFractionDigits:0}):'—';
// The same bundled artwork serves the current conditions and both forecast lists.
// Numbers follow the Météo74 illustrated collection. Paired entries are day/night.
const weatherArtwork={
 0:[1,7],1:[3,9],2:[4,10],3:6,45:74,48:77,
 51:13,53:14,55:15,56:49,57:50,61:16,63:17,65:18,66:51,67:53,
 71:37,73:38,75:39,77:48,80:[25,28],81:[26,29],82:[27,30],
 85:[32,35],86:[33,36],95:63,96:65,97:64,99:66
};
const coveredShowers={80:21,81:22,82:23,85:42,86:43};
const positive=value=>finite(value)&&value>0;
function wetHour(h,i){
 return positive(h.precipitation?.[i])||positive(h.rain?.[i])||positive(h.showers?.[i])||positive(h.snowfall?.[i]);
}
// A trace of precipitation may coexist with a dry WMO code. Keep explicit
// phenomena (fog, storms, freezing rain…) and never infer rain from probability.
function reportedWeather(code,precip,details={}){
 const rain=positive(details.rain),showers=positive(details.showers),snow=positive(details.snowfall);
 if(precip===0&&(rain||showers||snow))precip=undefined;
 if((code==null||[0,1,2,3].includes(code))&&(positive(precip)||rain||showers||snow)){
  code=snow?73:showers&&!rain?80:63;
 }
 return {code,precip};
}
function cloudState(code,cloud,precip){
 if(finite(cloud)&&cloud>=85){
  if(finite(code)&&code>=0&&code<=3)return 'covered';
  if(precip===0&&[51,53,55,61,63,80,81,82].includes(code))return 'interval';
  return 'overcast';
 }
 return finite(cloud)&&cloud>=0&&cloud<65?'breaks':'uncertain';
}
const percentage = value => finite(value) && value>=0 && value<=100;
function lowCoverage(total,low){
 // Some model fields differ by a few points. Ignore a strongly contradictory pair.
 if(!percentage(low))return null;
 if(!percentage(total))return low;
 if(low>total+8)return null;
 return Math.min(total,low);
}
function hasLowCloudLayer(cloud,low){
 if(!percentage(low)||low<20)return false;
 if(!percentage(cloud))return low>=75;
 if(cloud>=85)return low>=55&&low>=cloud*.62;
 return low>=35&&low>=cloud*.5;
}
function lowCloudSky(code,cloud,low,day,sunnyBreaks){
 if(!hasLowCloudLayer(cloud,low)||(!percentage(cloud)&&code!==3))return null;
 if(day&&sunnyBreaks===true)return [98,'Nuages bas et éclaircies'];
 if(!day&&percentage(cloud)&&cloud<70)return [99,'Nuages bas épars'];
 return [12,'Nuages bas'];
}
function detailedWeather(code,day,cloud,precip,details={}){
 const windy=finite(details.wind_speed_10m)&&details.wind_speed_10m>=40;
 const mixed=details.localPhase?details.localPhase==='mix':details.snowfall>0&&(details.rain>0||details.showers>0);
 if(mixed&&[51,53,55,61,63,65,71,73,75,80,81,82,85,86,95,97].includes(code)){
  if(code>=95)return [71,'Orage et pluie-neige'];
  const intensity=[55,65,75,82,86].includes(code)?2:[51,61,71,80].includes(code)?0:1;
  return [44+intensity,'Pluie et neige mêlées'];
 }
 if(code===95||code===97){
  if(details.wind_gusts_10m>=90)return [72,'Orage et fortes rafales'];
  if(precip===0)return [61,'Orage sec'];
  if(cloudState(code,cloud,precip)==='breaks')return [day?69:70,'Orage avec éclaircies'];
 }
 if(cloudState(code,cloud,precip)==='interval')return null;
 if(details.intermittent){
  if([51,53].includes(code))return [19,'Bruine intermittente'];
  if([61,63].includes(code))return [20,'Pluie intermittente'];
  if([71,73].includes(code))return [40,'Neige intermittente'];
 }
 if([0,1,2,3].includes(code)){
  // Low-level coverage during precipitation is not evidence of a separate stratus deck.
  const lowFraction=details.lowAllowed===false?null:lowCoverage(cloud,details.cloud_cover_low);
  // The instantaneous direct beam and hourly sunshine totals apply to different time windows.
  const direct=details.direct_normal_irradiance;
  const sun=details.sunnyBreaks??(finite(direct)&&percentage(cloud)?direct>120&&cloud<85:null);
  const breaks=day&&cloud>=85&&details.sunThroughCloud===true;
  const sky=lowCloudSky(code,cloud,lowFraction,day,breaks||sun);
  if(sky)return sky;
  if(breaks&&!windy)return [5,'Éclaircies possibles'];
  if(finite(cloud)&&cloud>=65&&cloud<85&&sun!==true)return [day?5:11,'Nuageux'];
  if(day&&code===2&&cloud>=65&&cloud<85&&sun===true)return [4,'Nuageux avec éclaircies'];
  if(code===0&&percentage(cloud)&&cloud>=40&&cloud<85)return [day?4:10,'Éclaircies'];
 }
 if(windy){
  if(code===0&&cloudState(code,cloud,precip)!=='covered')return [day?89:91,day?'Soleil et vent':'Nuit claire et vent'];
  if([0,1,2,3].includes(code))return [90,'Nuages et vent'];
  if([61,63,65].includes(code))return [24,'Pluie et vent'];
  if([71,73,75].includes(code))return [47,'Neige et vent'];
 }
 return null;
}
function weatherSymbol(code,day=true,cloud,precip,details){
 ({code,precip}=reportedWeather(code,precip,details));
 if(!finite(code)||!weatherArtwork[code])return null;
 const sky=cloudState(code,cloud,precip);
 let entry=detailedWeather(code,day,cloud,precip,details)?.[0];
 if(!entry){
  if(sky==='covered'||sky==='interval')entry=6;
  else if(sky!=='breaks'&&coveredShowers[code])entry=coveredShowers[code];
  else entry=weatherArtwork[code];
 }
 const number=Array.isArray(entry)?entry[day?0:1]:entry;
 return 'm74-'+String(number).padStart(3,'0');
}
function condition(code,day=true,cloud,precip,details){
 ({code,precip}=reportedWeather(code,precip,details));
 const special=detailedWeather(code,day,cloud,precip,details);
 if(special)return {label:special[1],icon:code>=95?'storm':code>=71?'snow':code>=51?'rain':'cloud'};
 const sky=cloudState(code,cloud,precip);
 if(sky==='covered')return {label:'Ciel couvert',icon:'cloud'};
 if(sky==='interval')return {label:'Couvert, pluie intermittente',icon:'cloud'};
 if(sky==='overcast'&&[80,81,82].includes(code))return {label:code===82?'Couvert, fortes averses':'Couvert, averses',icon:'rain'};
 if(sky==='overcast'&&[85,86].includes(code))return {label:'Couvert, averses de neige',icon:'snow'};
 if(code===0)return {label:day?'Ciel dégagé':'Nuit dégagée',icon:day?'sun':'moon'};
 if(code===1||code===2)return {label:code===1?'Peu nuageux':'Éclaircies',icon:day?'partly':'nightcloud'};
 if(code===3)return {label:'Ciel couvert',icon:'cloud'};
 if(code===45||code===48)return {label:code===48?'Brouillard givrant':'Brouillard',icon:'fog'};
 if([51,53,55].includes(code))return {label:'Bruine',icon:'rain'};
 if([56,57,66,67].includes(code))return {label:'Pluie verglaçante',icon:'sleet'};
 if([61,63,65].includes(code))return {label:code===65?'Pluie forte':code===61?'Pluie faible':'Pluie',icon:'rain'};
 if([71,73,75,77].includes(code))return {label:code===75?'Neige forte':'Neige',icon:'snow'};
 if([80,81,82].includes(code))return {label:code===82?'Fortes averses':'Averses',icon:'rain'};
 if([85,86].includes(code))return {label:'Averses de neige',icon:'snow'};
 if([95,96,97,99].includes(code))return {label:[96,99].includes(code)?'Orage avec grêle':'Orage',icon:'storm'};
 return {label:'Conditions indisponibles',icon:'unknown'};
}
function validPlace(p){return p&&typeof p.name==='string'&&p.name.length>0&&finite(p.latitude)&&finite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;}
function placeKey(p){return p.latitude.toFixed(3)+','+p.longitude.toFixed(3);}
const heightAt=typeof module==='object'&&module.exports?require('./forecast-heights.js'):root.ForecastHeights;
// A station summit and its village can share a name. Only a height at the
// requested coordinates belongs on the atmospheric downscaling request.
function forecastAltitude(point){
 const lat=point.lat??point.latitude,lon=point.lon??point.longitude;
 const z=point.ground??heightAt?.(lat,lon)?.z??point.elevation;
 return finite(z)&&z>0&&z<5000?Math.round(z):null;
}
function elevationQuery(params,points){
 const z=points.map(forecastAltitude);
 // Never turn a missing elevation into zero, or disable downscaling.
 if(z.length&&z.every(finite))params.set('elevation',z.join(','));
 return params;
}
// Sunshine is an interval total, not a reading at the timestamp. Only add
// the four complete quarter hours ending at this exact current observation.
function skyNow(data){
 const c=data?.current,q=data?.minutely_15;
 if(!c||!finite(c.time)||!Array.isArray(q?.time)||!Array.isArray(q.sunshine_duration)||
    data.minutely_15_units?.sunshine_duration!=='s'||data.current_units?.visibility!=='m')return c;
 const end=q.time.indexOf(c.time);
 if(end<3)return c;
 let sunHour=0;
 for(let i=0;i<4;i++){
  const seconds=q.sunshine_duration[end-i];
  if(q.time[end-i]!==c.time-900*i||!finite(seconds)||seconds<0||seconds>900)return c;
  sunHour+=seconds;
 }
 // At sunset the oldest sunny interval can drop out of the rolling hour.
 // Keep the preceding window separate, without counting 75 min as one hour.
 const first=q.sunshine_duration[end-4];
 const sunPrior=end>=4&&q.time[end-4]===c.time-3600&&finite(first)&&first>=0&&first<=900?
  sunHour-q.sunshine_duration[end]+first:null;
 return {...c,sunHour,sunPrior};
}
const currentFields='visibility,cloud_cover_mid,cloud_cover_high,temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,cloud_cover_low,direct_normal_irradiance,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
function forecastURL(p,includeMidnight=false){
 if(!validPlace(p))throw Error('Coordonnées incorrectes');
 const q=new URLSearchParams({latitude:p.latitude,longitude:p.longitude,timezone:'auto',timeformat:'unixtime',forecast_days:includeMidnight?11:10,temperature_unit:'celsius',wind_speed_unit:'kmh',precipitation_unit:'mm',
 minutely_15:'temperature_2m,sunshine_duration',past_minutely_15:4,forecast_minutely_15:1,
 current:currentFields,
 hourly:'temperature_2m,wet_bulb_temperature_2m,snowfall_height,freezing_level_height,relative_humidity_2m,precipitation_probability,precipitation,rain,showers,snowfall,weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,sunshine_duration,visibility,wind_speed_10m,wind_gusts_10m,is_day,cape,apparent_temperature,pressure_msl,wind_direction_10m',
 daily:'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max'});
 return 'https://api.open-meteo.com/v1/forecast?'+elevationQuery(q,[p]);
}
function date(epoch,zone,opts){if(!finite(epoch))return '—';try{return new Intl.DateTimeFormat('fr-FR',{timeZone:zone||'Europe/Paris',...opts}).format(new Date(epoch*1000));}catch{return '—';}}
const clock=(t,z)=>date(t,z,{hour:'2-digit',minute:'2-digit'});
// The axis depends on the entire series, never on the visible time window.
function chartTemperatureScale(hours){
 const values=hours.map(h=>h.temperature).filter(finite);
 if(!values.length)return {low:-5,high:15,step:5};
 const min=Math.min(...values),max=Math.max(...values);
 for(const step of [1,2,5,10,15,20,25,50,100]){
  let low=Math.floor((min-.25)/step)*step,high=Math.ceil((max+.25)/step)*step;
  if(high-low>6*step)continue;
  while(high-low<4*step){
   if(min-low<high-max)low-=step;else high+=step;
  }
  return {low,high,step};
 }
 return {low:Math.floor(min),high:Math.ceil(max),step:Math.ceil((max-min)/4)};
}
// Keep gaps aligned to their UTC hour, including changes in local time.
const chartRadius=7*24;
// Cubic Hermite segments with harmonic-mean slopes. Opposing slopes
// flatten at the measured extremum. Missing samples split the path.
function temperaturePaths(values,x,y){
 let line='',fill='',first=-1;
 const pt=(i,v)=>x(i).toFixed(2)+' '+y(v).toFixed(2);
 function slope(i){
  const a=values[i-1],b=values[i],c=values[i+1];
  if(!finite(a))return finite(c)?c-b:0;
  if(!finite(c))return b-a;
  const left=b-a,right=c-b;
  return left*right>0?2*left*right/(left+right):0;
 }
 values.forEach((v,i)=>{
  if(!finite(v))return;
  let cmd;
  if(first<0){first=i;cmd='M'+pt(i,v);}
  else cmd='C'+pt(i-2/3,values[i-1]+slope(i-1)/3)+' '+pt(i-1/3,v-slope(i)/3)+' '+pt(i,v);
  line+=cmd;fill+=cmd;
  if(!finite(values[i+1])){fill+='V207H'+x(first).toFixed(2)+'Z';first=-1;}
 });
 return {line,fill};
}
function chartHours(data,now){
 const hour=Math.floor(now/3600)*3600,byTime=new Map();
 data.hourly.time.forEach((time,i)=>{
  const t=data.hourly.temperature_2m?.[i],mm=data.hourly.precipitation?.[i];
  byTime.set(time,{time,temperature:finite(t)?t:null,rain:finite(mm)&&mm>=0?mm:null});
 });
 return Array.from({length:2*chartRadius+1},(_,i)=>{
  const time=hour+(i-chartRadius)*3600;
  return byTime.get(time)||{time,temperature:null,rain:null};
 });
}
function alignForecast(rows,hourly,now){
 const stamps=new Map(hourly.time.map((t,i)=>[t,i]));
 for(const h of rows){
  if(h.time<=now||h.time>now+chartRadius*3600)continue;
  const i=stamps.get(h.time);
  if(i===undefined)continue;
  const t=hourly.temperature_2m?.[i],mm=hourly.precipitation?.[i];
  if(finite(t))h.temperature=t;
  if(finite(mm)&&mm>=0)h.rain=mm;
 }
}
function hours(data,now=Date.now()/1000,days=1){
 days=Number.isInteger(days)&&days>=1&&days<=7?days:1;
 const h=data?.hourly;
 if(!Array.isArray(h?.time))return [];
 const floor=Math.floor(now/3600)*3600;
 return h.time.map((time,i)=>({
  time,i,temperature:h.temperature_2m?.[i],probability:h.precipitation_probability?.[i],code:h.weather_code?.[i],cloud:h.cloud_cover?.[i],precip:h.precipitation?.[i],
  details:{cloud_cover_low:h.cloud_cover_low?.[i],lowAllowed:h.lowAllowed?.[i],
   sunThroughCloud:h.sunThroughCloud?.[i]===true,
   sunnyBreaks:percentage(h.cloud_cover?.[i])&&h.cloud_cover[i]<85&&hourSunshine(h,i)>=600,
   wind_speed_10m:h.wind_speed_10m?.[i],wind_gusts_10m:h.wind_gusts_10m?.[i],
   rain:h.rain?.[i],showers:h.showers?.[i],snowfall:h.snowfall?.[i],localPhase:h.localPhase?.[i]},
  isDay:h.is_day?.[i]!==0
 })).filter(x=>x.time>=floor&&x.time<floor+days*24*3600);
}
// Sunshine is a total for the preceding hour. Use the value ending the displayed hour.
function hourSunshine(hourly,i){
 const seconds=hourly.skySunshine?.[i]??hourly.sunshine_duration?.[i+1];
 return finite(seconds)&&seconds>=0&&seconds<=3600?seconds:null;
}
function drySkyCode(total,clear){
 return clear&&total<=12?0:total<=40?1:total<85?2:3;
}
function periodClouds(hourly,indices){
 let totalSum=0,lowSum=0,totalCount=0,lowCount=0;
 let comparedDry=0,clearHours=0;
 let lightHours=0,sunHours=0,breakSeconds=0,breakHours=0;
 let assessed=0,supported=0,run=0,longest=0,stratusHours=0,previous=-2;
 const compared=[0,0,0],modelSum=[0,0,0],modelCount=[0,0,0];
 for(const i of indices){
  const allowed=hourly.lowAllowed?.[i];
  if(typeof allowed==='boolean'){assessed++;if(allowed)supported++;}
  const mask=hourly.lowModelMask?.[i]||0;
  for(let k=0;k<3;k++){
   if(mask&(1<<k))compared[k]++;
   const cover=hourly.lowByModel?.[k]?.[i];
   if(percentage(cover)){modelSum[k]+=cover;modelCount[k]++;}
  }
  if(hourly.stratusSignal?.[i]){run=i===previous+1?run+1:1;longest=Math.max(longest,run);stratusHours++;}else run=0;
  previous=i;
  const total=hourly.cloud_cover?.[i];
  if(percentage(total)){totalSum+=total;totalCount++;}
  if(percentage(total)&&hourly.comparedSky?.[i]&&[0,1,2,3].includes(hourly.weather_code?.[i])&&!wetHour(hourly,i)){
   comparedDry++;
   if(hourly.weather_code[i]===0)clearHours++;
  }
  const low=lowCoverage(total,hourly.cloud_cover_low?.[i]);
  if(low!==null){lowSum+=low;lowCount++;}
  if(hourly.is_day?.[i]===1){
   lightHours++;
   const seconds=hourSunshine(hourly,i);
   if(seconds!==null&&percentage(total)){
    sunHours++;
    if(total<85)breakSeconds+=seconds;
    else if(hourly.sunThroughCloud?.[i]===true)breakHours++;
   }
  }
 }
 // A lone value in an otherwise missing series cannot describe the period.
 const required=Math.max(1,Math.ceil(2*indices.length/3));
 const sunnyBreaks=lightHours>0&&sunHours>=Math.ceil(2*lightHours/3)
  ?breakSeconds>=Math.max(600,lightHours*300):null;
 const modelMask=compared.reduce((mask,n,k)=>n>=required?mask|(1<<k):mask,0);
 // A single grey hour should not define a whole dry period. Only
 // reclassify when the comparison covers at least two thirds of it.
 const total=totalCount>=required?totalSum/totalCount:null;
 const dryCode=comparedDry>=required?drySkyCode(total,clearHours*2>indices.length):null;
 // Count the daylight left in a shortened period. One hour can matter
 // near the end of the morning, but cannot define a six-hour outlook.
 const sunThroughCloud=lightHours>0&&breakHours>=Math.ceil(lightHours/3)&&sunHours>=Math.ceil(2*lightHours/3);
 return {total,dryCode,low:lowCount>=required?lowSum/lowCount:null,sunnyBreaks,sunThroughCloud,
  lowAllowed:assessed>=required?supported>assessed/2:null,modelMask,
  modelLow:modelCount.map((n,k)=>n>=required?Math.round(modelSum[k]/n):null),
  stratus:longest>=3&&stratusHours>=required};
}
function daytimeClouds(hourly,indices){
 const daylight=indices.filter(i=>hourly.is_day?.[i]===1);
 const sky=periodClouds(hourly,daylight.length?daylight:indices);
 // Daily WMO is the most severe event, not the prevailing daytime sky.
 // A complete dry series still works if the comparison service is offline.
 // Partial daylight, missing codes and isolated clear hours are insufficient.
 if(indices.length>=23&&daylight.length>=4&&percentage(sky.total)){
  const ordinary=daylight.filter(i=>[0,1,2,3].includes(hourly.weather_code?.[i])&&
   !wetHour(hourly,i)&&percentage(hourly.cloud_cover?.[i]));
  const fog=daylight.filter(i=>[45,48].includes(hourly.weather_code?.[i]));
  const passingFog=fog.length===1&&hourly.weather_code[fog[0]]===45&&sky.sunnyBreaks&&sky.total<75;
  if(ordinary.length>=Math.ceil(daylight.length*.8)&&(!fog.length||passingFog)&&
     ordinary.filter(i=>hourSunshine(hourly,i)!==null).length>=Math.ceil(daylight.length*2/3)){
   const clear=ordinary.filter(i=>hourly.cloud_cover[i]<=15&&hourSunshine(hourly,i)>=1800).length;
   // A partly compared period with no predicted sun is ambiguous.
   if(!finite(sky.dryCode)&&(sky.sunnyBreaks||!daylight.some(i=>hourly.comparedSky?.[i])))
    sky.dryCode=drySkyCode(sky.total,clear*2>daylight.length);
   sky.dryDaylight=true;
  }
 }
 return sky;
}
function dailyClouds(data,i){
 const h=data.hourly,day=data.daily,indices=[];
 if(h?.time&&finite(day?.time?.[i])){
  const begin=day.time[i],end=day.time[i+1]??begin+86400;
  for(let j=0;j<h.time.length;j++)if(h.time[j]>=begin&&h.time[j]<end)indices.push(j);
 }
 return daytimeClouds(h||{},indices);
}
function dailyCloud(data,i){
 const h=data.hourly,day=data.daily;
 if(!h?.cloud_cover||!day?.time?.[i])return null;
 const begin=day.sunrise?.[i]??day.time[i],end=day.sunset?.[i]??day.time[i+1]??begin+86400;
 let total=0,n=0;
 for(let j=0;j<h.time.length;j++)if(h.time[j]>=begin&&h.time[j]<end&&h.is_day?.[j]!==0&&finite(h.cloud_cover[j])){total+=h.cloud_cover[j];n++;}
 return n?total/n:null;
}
function validForecast(d){return d&&finite(d.current?.time)&&Array.isArray(d.hourly?.time)&&Array.isArray(d.daily?.time)&&typeof d.timezone==='string';}
function direction(v){return finite(v)?['N','NE','E','SE','S','SO','O','NO'][Math.round(v/45)%8]:'—';}
function scale(values){const clean=values.filter(finite);if(!clean.length)return null;let low=Math.floor(Math.min(...clean))-1,high=Math.ceil(Math.max(...clean))+1;return {low,high,ratio:v=>(v-low)/(high-low)};}
const api={temperaturePaths,alignForecast,chartRadius,chartTemperatureScale,chartHours,finite,fmt,normalizeSearch,condition,weatherSymbol,reportedWeather,wetHour,validPlace,placeKey,forecastAltitude,elevationQuery,skyNow,currentFields,forecastURL,date,clock,hours,dailyCloud,dailyClouds,drySkyCode,periodClouds,daytimeClouds,hasLowCloudLayer,validForecast,direction,scale};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MeteoCore=api;
})(typeof window!=='undefined'?window:globalThis);
