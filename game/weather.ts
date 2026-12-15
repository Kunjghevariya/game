import type { Weather } from "./store";

export function weatherFromSnapshot(code:number,rain:number):Weather {
  if(code>=95&&code<=99||rain>=5.0)return "Monsoon";
  if(rain>=.2||[51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code))return "Rain";
  if(code===45||code===48)return "Fog";
  return "Clear";
}

export async function requestSuratWeather(signal:AbortSignal){
  const url=new URL("https://api.open-meteo.com/v1/forecast");
  url.search=new URLSearchParams({latitude:"21.190",longitude:"72.815",current:"weather_code,rain,precipitation",timezone:"Asia/Kolkata"}).toString();
  const response=await fetch(url,{signal,credentials:"omit",cache:"no-store"});
  if(!response.ok)throw Error("Weather service unavailable");
  const result=await response.json() as {current?:{time?:unknown;rain?:unknown;weather_code?:unknown;precipitation?:unknown}};
  const data=result.current;
  if(!data||typeof data.weather_code!=="number"||typeof data.time!=="string"||!Number.isFinite(data.weather_code)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(data.time))throw Error("Weather data unavailable");
  const rain=typeof data.rain==="number"?data.rain:typeof data.precipitation==="number"?data.precipitation:0;
  return {weather:weatherFromSnapshot(data.weather_code,rain),observed:data.time};
}
