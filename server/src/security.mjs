import { randomBytes, scrypt as scryptCallback, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt=promisify(scryptCallback);
export const MAX_FILE_BYTES=50*1024*1024;
export class ApiError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
export function requireThat(condition,status,message){if(!condition)throw new ApiError(status,message);}
export function text(value,name,max=200){requireThat(typeof value==='string'&&value.trim().length>0&&value.length<=max,400,`Invalid ${name}.`);return value.trim();}
// Accounts — Identity validation. Keep controls/bidi out of single-line identity fields.
export function accountName(value){
 const name=text(value,'name',100);
 requireThat(!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value),400,'Enter a name without control or invisible formatting characters.');return name;
}
export function email(value){
 const e=text(value,'email',254).toLowerCase();
 const valid=/^[a-z0-9.!#$%&'*+\/=?^_\x60{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
 requireThat(!/[\p{Cc}\p{Cf}]/u.test(value)&&valid.test(e)&&e.indexOf('@')<=64&&!e.startsWith('.')&&!e.includes('..')&&!e.includes('.@'),400,'Enter a valid email.');return e;
}
export const MIN_PASSWORD_LENGTH=5;
export function password(value){requireThat(typeof value==='string'&&value.length>=MIN_PASSWORD_LENGTH&&value.length<=128,400,'Use a password with 5–128 characters.');return value;}
export const digest=value=>createHash('sha256').update(value).digest('hex');
export const token=()=>randomBytes(32).toString('base64url');
let hashing=0;
async function derive(raw,salt,N){
  requireThat(hashing<2,503,'Sign-in is busy. Try again shortly.');hashing++;
  try{return await scrypt(raw,salt,64,{N,r:8,p:1,maxmem:192*1024*1024});}finally{hashing--;}
}
export async function hashPassword(raw,N=131072){const salt=randomBytes(16).toString('hex');return `scrypt$${N}$${salt}$${(await derive(password(raw),salt,N)).toString('hex')}`;}
export async function verifyPassword(raw,encoded){
  if(typeof raw!=='string'||raw.length>128)return false;
  const [algorithm,cost,salt,hash]=String(encoded).split('$');const N=Number(cost);
  if(algorithm!=='scrypt'||![16384,131072].includes(N)||!salt||!/^[0-9a-f]{128}$/.test(hash||''))return false;
  const actual=await derive(raw,salt,N);return timingSafeEqual(actual,Buffer.from(hash,'hex'));
}
export function publicAccount(a){return {id:a.id,student_number:a.student_number??null,email:a.email,name:a.name,role:a.role,status:a.status,must_change_password:!!a.must_change_password};}
export function canManage(account,ownerId){return account.status==='active'&&(account.role==='admin'||account.role==='instructor'&&account.id===ownerId);}

/** Institutional ID, supplied/verified by an administrator, never by student enrollment. */
export function studentNumber(raw){
 const value=text(raw,'student ID number',32).toUpperCase();
 requireThat(/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(value),400,'Student ID must contain 3–32 letters, digits or hyphens.');return value;
}
