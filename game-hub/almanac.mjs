import lunar from './vendor/lunar/lunar.cjs';
let cachedDate='',cached;
// Receive the server's Beijing calendar date, not the visitor's device timezone.
export function dailyAlmanac(date){
 if(date===cachedDate)return cached;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Invalid calendar date');
 const [year,month,day]=date.split('-').map(Number),solar=lunar.Solar.fromYmd(year,month,day),calendar=solar.getLunar();
 cached={date,year,month,day,weekday:'星期'+solar.getWeekInChinese(),lunar:calendar.getYearInGanZhi()+'年 · '+calendar.getMonthInChinese()+'月'+calendar.getDayInChinese(),yi:calendar.getDayYi().slice(0,4),ji:calendar.getDayJi().slice(0,4)};cachedDate=date;return cached;
}
