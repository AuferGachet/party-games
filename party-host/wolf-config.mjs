export const WOLF_ROLES=['wolf','seer','witch','hunter','villager'];
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
export function recommendedWolfRoles(n){const wolf=n>=9?3:2,hunter=n===8?1:0;return {wolf,seer:1,witch:1,hunter,villager:n-wolf-2-hunter}}
export function validateWolfRoles(input){
 assert(input&&typeof input==='object'&&!Array.isArray(input),'请设置角色人数');
 assert(Object.keys(input).every(k=>WOLF_ROLES.includes(k)),'存在不支持的身份');
 const roles=Object.fromEntries(WOLF_ROLES.map(k=>[k,input[k]??(k==='hunter'?0:undefined)]));
 assert(Object.values(roles).every(n=>Number.isInteger(n)&&n>=0&&n<=12),'角色数量需要是 0–12 的整数');
 const total=Object.values(roles).reduce((a,b)=>a+b,0);
 assert(total>=6&&total<=12&&roles.wolf>=1&&roles.wolf<total-roles.wolf&&['seer','witch','hunter'].every(k=>roles[k]<=1),'需 6–12 人，狼人至少 1 名且少于好人；预言家、女巫、猎人最多各 1 名');
 return roles;
}
export function validateWolfVictory(value,roles){assert(['city','edge'].includes(value),'请选择屠城或屠边');assert(value!=='edge'||roles.villager>0&&roles.seer+roles.witch+roles.hunter>0,'屠边配置必须同时有神职和平民');return value}
