import { responseBytes } from './transport.mjs';
import { LocalMaterials } from '../server/src/materials.mjs';
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { DatabaseSync, backup } from "node:sqlite";
import { installPracticeTemplate } from "./template.mjs";
import { createAcademy } from "../server/src/server.mjs";
import { hashPassword } from "../server/src/security.mjs";
import { detectImageMime, MAX_IMAGE_BYTES } from "../server/src/richtext.mjs";
import { externalUrl } from "../server/src/links.mjs";
import { materialPresentation, describeLink } from "./materials.mjs";

const demoPassword = (role) => `${role}-local-demonstration-only`;
const roles = ["admin", "instructor"];
export async function startLocal(directory, {legacyFixture=false,materialsForTests=false}={}) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const database=join(directory,"academy.sqlite"),snapshot=join(directory,"academy-before-pc-0.12.sqlite");
  if(existsSync(database)&&!existsSync(snapshot)){
    const previous=new DatabaseSync(database,{readOnly:true});
    try{if(previous.prepare('PRAGMA user_version').get().user_version<15)await backup(previous,snapshot);}finally{previous.close();}
  }
  const academy = await createAcademy({
    dbPath: join(directory, "academy.sqlite"),
    materials: materialsForTests ? new LocalMaterials(join(directory,"files")) : undefined,
  });
  // Seed only a completely empty LOCAL demonstration database; never touch a remote service.
  if (!academy.db.prepare("SELECT id FROM accounts LIMIT 1").get()) {
    const hashes = [];
    for (const role of roles)
      hashes.push(await hashPassword(demoPassword(role)));
    const ids = roles.map(() => randomUUID());
    academy.db.exec("BEGIN IMMEDIATE");
    try {
      roles.forEach((role, i) =>
        academy.db
          .prepare(
            "INSERT INTO accounts(id,email,name,role,password_hash,must_change_password,created_at,student_number) VALUES(?,?,?,?,?,0,?,NULL)",
          )
          .run(
            ids[i],
            `${role}@academy.test`,
            role === "admin" ? "Administrator" : "Demo instructor",
            role,
            hashes[i],
            Date.now(),
          ),
      );
      const subject = randomUUID();
      const seededAt = Date.now();
      academy.db
        .prepare(
          "INSERT INTO subjects(id,title,description,owner_id,created_at,self_enrol,eligibility_all) VALUES(?,?,?,?,?,1,1)",
        )
        .run(
          subject,
          "Introduction to Aeronautics",
          "A place for your lessons, references and learning activities.",
          ids[1],
          seededAt,
        );
      academy.db
        .prepare(
          "INSERT INTO subject_instructors(subject_id,instructor_id,access_level,status,updated_by,updated_at) VALUES(?,?,'editor','active',?,?)",
        )
        .run(subject, ids[1], ids[0], seededAt);
      const materialId = randomUUID();
      academy.db
        .prepare(
          "INSERT INTO items(id,subject_id,owner_id,kind,title,body,published,created_at,material_mode,sort_order) VALUES(?,?,?,'material',?,?,1,?,'text',0)",
        )
        .run(
          materialId,
          subject,
          ids[1],
          "The principles of flight",
          "The principles of flight\nExplore NASA’s guide to the forces that act on an aircraft.\nhttps://www1.grc.nasa.gov/beginners-guide-to-aeronautics/",
          Date.now(),
        );
      academy.db
        .prepare(
          "INSERT INTO items(id,subject_id,owner_id,kind,title,body,published,created_at,material_mode,sort_order) VALUES(?,?,?,'activity',?,?,1,?,'file',1)",
        )
        .run(
          randomUUID(),
          subject,
          ids[1],
          "Reflect on the four forces",
          "In your own words, describe how lift, weight, thrust and drag interact during steady flight.",
          Date.now(),
        );
      academy.db.prepare("UPDATE items SET parent_id=? WHERE subject_id=? AND kind='activity'").run(materialId,subject);
      academy.db
        .prepare(
          "INSERT INTO announcements(id,title,body,author_id,created_at) VALUES(?,?,?,?,?)",
        )
        .run(
          randomUUID(),
          "Welcome to your learning workspace",
          "Choose a subject to begin. Open material links in your browser, and keep your learning organized here.",
          ids[0],
          Date.now(),
        );
      academy.db.exec("COMMIT");
    } catch (error) {
      academy.db.exec("ROLLBACK");
      await academy.close();
      throw error;
    }
  }
  if(!legacyFixture)try{await installPracticeTemplate(academy.db);}catch(error){await academy.close();throw error;}
  // A private random header also prevents other local browser tabs from reaching this test API.
  const accessKey = randomBytes(32).toString("hex");
  const handler = academy.server.listeners("request")[0];
  academy.server.removeAllListeners("request");
  academy.server.on("request", (req, res) => {
    if (req.headers["x-academy-desktop"] !== accessKey) {
      res.writeHead(403);
      res.end();
      return;
    }
    handler(req, res);
  });
  await new Promise((resolve) =>
    academy.server.listen(0, "127.0.0.1", resolve),
  );
  return {
    academy,
    accessKey,
    origin: `http://127.0.0.1:${academy.server.address().port}`,
  };
}

export function validateOrigin(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Enter your organization’s HTTPS server address.");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error(
      "Use an HTTPS origin without a path, query or credentials.",
    );
  return url.origin;
}
function validateRequest(path, options) {
  if (
    typeof path !== "string" ||
    !/^\/v1\/[a-z0-9/-]+(?:\?offset=\d{1,6})?$/.test(path) ||
    path.includes("//") ||
    path.length > 250
  )
    throw new Error("Invalid Academy request.");
  const method = options.method || "GET";
  if (!["GET", "POST", "PATCH", "DELETE"].includes(method))
    throw new Error("Invalid request method.");
  if (
    options.body !== undefined &&
    Buffer.byteLength(JSON.stringify(options.body)) > 131072
  )
    throw new Error("This entry is too long.");
  if (options.key && !/^[a-f0-9-]{36}$/.test(options.key))
    throw new Error("Invalid submission key.");
  return method;
}
export class AcademyBridge {
  constructor(local, { fetcher = fetch, openExternal = async () => {} } = {}) {
    this.local = local;
    this.fetcher = fetcher;
    this.openExternal = openExternal;
    this.origin = local.origin;
    this.token = "";
    this.mode = "local";
    this.account = null;
    this.getCache = new Map();
    this.syncInFlight = null;
  }
  clearCache() {
    this.getCache.clear();
  }
  async fetch(path, options = {}, binary = false) {
    const method = validateRequest(path, options);
    const identity = this.origin + "|" + this.token;
    const isConditionalGet = !binary && method === "GET" && Boolean(this.token);
    const cacheKey = isConditionalGet ? `${identity}|${path}` : "";
    const cached = isConditionalGet ? this.getCache.get(cacheKey) : null;
    if (method !== "GET") this.clearCache();
    const headers = {"X-Academy-Features":"choice-forms-v1"};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (this.mode === "local")
      headers["X-Academy-Desktop"] = this.local.accessKey;
    if (options.body !== undefined)
      headers["Content-Type"] = "application/json";
    if (options.key) headers["Idempotency-Key"] = options.key;
    if (cached?.etag) headers["If-None-Match"] = cached.etag;
    let response;
    try {
      response = await this.fetcher(this.origin + path, {
        method,
        headers,
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new Error(
        "Cannot reach the learning service. Your unsaved text is still here. Try again.",
      );
    }
    if(identity!==this.origin+"|"+this.token){const error=new Error("The session changed. Sign in again.");error.status=401;throw error;}
    if (response.status === 304 && cached) {
      return structuredClone(cached.data);
    }
    if (response.status === 401) {
      this.token = "";
      this.account = null;
      this.clearCache();
    }
    if (!response.ok) {
      let error = {};
      try {
        error = JSON.parse((await responseBytes(response, 65536)).toString("utf8"));
      } catch { /* Reverse proxy or gateway may return non-JSON HTML errors. */ }
      const err = new Error(
        error.error || error.message || `Request failed (${response.status}).`,
      );
      err.status = response.status;
      throw err;
    }
    const bytes=await responseBytes(response,binary?50*1024*1024:2*1024*1024);
    if(identity!==this.origin+"|"+this.token){const error=new Error("The session changed. Sign in again.");error.status=401;throw error;}
    if(binary){const digest=response.headers.get("X-Content-SHA256");if(path.endsWith("/content")&&(!digest||createHash("sha256").update(bytes).digest("hex")!==digest||bytes.subarray(0,5).toString()!=="%PDF-"||!bytes.subarray(-1024).includes(Buffer.from("%%EOF"))))throw new Error("Material integrity check failed.");return bytes;}
    const parsed = JSON.parse(bytes.toString("utf8"));
    const etag = isConditionalGet ? response.headers?.get?.("ETag") : null;
    if (etag) {
      if (this.getCache.size >= 64) {
        const oldest = this.getCache.keys().next().value;
        this.getCache.delete(oldest);
      }
      this.getCache.set(cacheKey, { etag, data: parsed });
      return structuredClone(parsed);
    }
    return parsed;
  }
  async login({ mode = "local", origin, username, password }) {
    if (!["local", "organization"].includes(mode))
      throw new Error("Choose a workspace.");
    if (this.token) await this.logout();
    this.clearCache();
    this.mode = mode;
    this.origin = mode === "local" ? this.local.origin : validateOrigin(origin);
    let email = String(username || "").trim();
    let pass = password;
    const alias = email.replace(/@academy\.test$/i, "").toLowerCase();
    if (mode === "local" && roles.includes(alias)) {
      email = `${alias}@academy.test`;
      if (password === alias) pass = demoPassword(alias);
    }
    const result = await this.fetch("/v1/auth/login", {
      method: "POST",
      body: { email, password: pass },
    });
    if (!["admin", "instructor"].includes(result.account?.role)) {
      this.token = result.token || "";
      try {
        if (this.token) await this.fetch("/v1/auth/logout", { method: "POST" });
      } catch { /* Best-effort session cleanup for rejected role. */ }
      this.token = "";
      this.account = null;
      this.clearCache();
      const err = new Error("Aeronautical Course Library desktop is for administrators and instructors only.");
      err.status = 403;
      throw err;
    }
    this.token = result.token;
    this.account = result.account;
    return {
      account: result.account,
      mode,
      origin: mode === "organization" ? this.origin : null,
    };
  }
  async request(path, options = {}) {
    if (!this.token) {
      const error = new Error("Sign in to continue.");
      error.status = 401;
      throw error;
    }
    const cleanPath = path.split("?")[0];
    if (
      cleanPath.startsWith("/v1/auth/login") ||
      cleanPath.endsWith("/export") ||
      cleanPath.endsWith("/content") ||
      cleanPath.includes("/images")
    )
      throw new Error("Use the dedicated sign-in or media action.");
    if (
      /^\/v1\/subjects\/discover$/.test(cleanPath) ||
      /\/(enrol|eligibility|learners|complete|submission|answers|quiz|grade)(?:\/|$)/.test(cleanPath) ||
      /^\/v1\/admin\/enrolments$/.test(cleanPath) ||
      /^\/v1\/submissions\//.test(cleanPath)
    ) {
      const error = new Error("Student features are not available in this desktop application.");
      error.status = 403;
      throw error;
    }
    let opts = options;
    if (
      path === "/v1/auth/password" &&
      this.mode === "local" &&
      options.body &&
      typeof options.body.current_password === "string" &&
      this.account?.email
    ) {
      const alias = this.account.email.replace(/@academy\.test$/i, "").toLowerCase();
      if (
        roles.includes(alias) &&
        this.account.email.toLowerCase() === `${alias}@academy.test` &&
        options.body.current_password === alias
      ) {
        opts = {
          ...options,
          body: { ...options.body, current_password: demoPassword(alias) },
        };
      }
    }
    const result = await this.fetch(path, opts);
    if (["/v1/auth/password","/v1/auth/logout-all"].includes(path)) {
      this.token = "";
      this.account = null;
      this.clearCache();
    }
    if (Array.isArray(result.items))
      result.items = result.items.map((item) => ({ ...item, material: materialPresentation(item) }));
    return result;
  }
  // Sync — No local-demo uploads; all shared edits/results already save through the API.
  async sync() {
    if (this.syncInFlight) return this.syncInFlight;
    const run = (async () => {
      const me = await this.request('/v1/me');
      if (me.capabilities?.sync !== 'refresh-v1') throw new Error('Update the Academy backend to enable sync.');
      const receipt = await this.request('/v1/sync');
      this.account = receipt.account;
      return { ...receipt, mode: this.mode, capabilities: me.capabilities };
    })();
    this.syncInFlight = run;
    try {
      return await run;
    } finally {
      if (this.syncInFlight === run) this.syncInFlight = null;
    }
  }
  async readMaterial(id, revision) {
    if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('Choose a material.');
    const {item}=await this.request(`/v1/items/${id}`);
    if(item.kind!=='material'||!item.has_file||item.revision!==revision)throw new Error('Material changed. Sync before reading.');
    const bytes=await this.fetch(`/v1/items/${id}/content`,{},true);
    const current=await this.request(`/v1/items/${id}`);
    if(current.item.revision!==revision)throw new Error('Material changed. Sync before reading.');
    return {data:bytes.toString('base64'),title:item.title,revision};
  }
  async uploadMaterial(id, version, bytes) {
    if(!/^[a-f0-9-]{36}$/.test(id)||!Number.isInteger(version)||!Buffer.isBuffer(bytes)||bytes.length>50*1024*1024||bytes.subarray(0,5).toString()!=='%PDF-'||!bytes.subarray(-1024).includes(Buffer.from('%%EOF')))
      throw new Error('Choose a complete PDF up to 50 MiB.');
    const {item}=await this.request(`/v1/items/${id}`);
    if(item.material_mode!=='file'||item.edit_version!==version)throw new Error('Material changed. Sync before uploading.');
    this.clearCache();
    const identity=this.origin+'|'+this.token;
    const response=await this.fetcher(this.origin+`/v1/items/${id}/file`,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(150000),body:bytes,
      headers:{Authorization:'Bearer '+this.token,'Content-Type':'application/pdf','X-Item-Version':String(version),
        ...(this.mode==='local'?{'X-Academy-Desktop':this.local.accessKey}:{})}});
    if(identity!==this.origin+'|'+this.token)throw new Error('The session changed during upload.');
    let result = {};
    try { result = JSON.parse((await responseBytes(response, 65536)).toString("utf8")); } catch { /* Non-JSON gateway error. */ }
    if(!response.ok){const error=new Error(result.error||`Upload failed (${response.status}).`);error.status=response.status;if(response.status===401){this.token='';this.account=null;this.clearCache();}throw error;}
    return result;
  }
  async uploadImage(subjectId, bytes) {
    if(!this.token){const error=new Error('Sign in to continue.');error.status=401;throw error;}
    if(!/^[a-f0-9-]{36}$/.test(subjectId))throw new Error('Choose a subject.');
    if(!Buffer.isBuffer(bytes)||bytes.length<12||bytes.length>MAX_IMAGE_BYTES)throw new Error('Paste or choose an image up to 5 MB.');
    const mime=detectImageMime(bytes);
    if(!mime)throw new Error('Unsupported image format. Use PNG, JPEG, WebP, or GIF.');
    const identity=this.origin+'|'+this.token;
    const response=await this.fetcher(this.origin+`/v1/subjects/${subjectId}/images`,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),body:bytes,
      headers:{Authorization:'Bearer '+this.token,'Content-Type':mime,
        ...(this.mode==='local'?{'X-Academy-Desktop':this.local.accessKey}:{})}});
    if(identity!==this.origin+'|'+this.token){const error=new Error('The session changed. Sign in again.');error.status=401;throw error;}
    let result = {};
    try { result = JSON.parse((await responseBytes(response, 65536)).toString("utf8")); } catch { /* Non-JSON gateway error. */ }
    if(!response.ok){const error=new Error(result.error||`Image upload failed (${response.status}).`);error.status=response.status;if(response.status===401){this.token='';this.account=null;this.clearCache();}throw error;}
    return {...result,dataUrl:`data:${mime};base64,${bytes.toString('base64')}`};
  }
  async readImage({ itemId, subjectId, imageId }) {
    if(!this.token){const error=new Error('Sign in to continue.');error.status=401;throw error;}
    if(!/^[a-f0-9-]{36}$/.test(imageId))throw new Error('Invalid image.');
    let path;
    if(itemId&&/^[a-f0-9-]{36}$/.test(itemId))path=`/v1/items/${itemId}/images/${imageId}`;
    else if(subjectId&&/^[a-f0-9-]{36}$/.test(subjectId))path=`/v1/subjects/${subjectId}/images/${imageId}`;
    else throw new Error('Choose an entry or subject.');
    const identity=this.origin+'|'+this.token;
    const headers={Authorization:'Bearer '+this.token,...(this.mode==='local'?{'X-Academy-Desktop':this.local.accessKey}:{})};
    let response;
    try{
      response=await this.fetcher(this.origin+path,{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(30000)});
    }catch{
      throw new Error('Could not load pasted image.');
    }
    if(identity!==this.origin+'|'+this.token){const error=new Error('The session changed. Sign in again.');error.status=401;throw error;}
    if(!response.ok){
      if(response.status===401){this.token='';this.account=null;this.clearCache();}
      const error=new Error('Image unavailable.');error.status=response.status;throw error;
    }
    const bytes=await responseBytes(response,MAX_IMAGE_BYTES);
    const digest=response.headers.get('X-Content-SHA256');
    const mime=detectImageMime(bytes);
    if(!mime||!digest||createHash('sha256').update(bytes).digest('hex')!==digest)throw new Error('Image integrity check failed.');
    return {mime_type:mime,dataUrl:`data:${mime};base64,${bytes.toString('base64')}`};
  }
  inspectLink(raw) {
    const link = describeLink(raw);
    // Attached links are stored as plain text, using the backend's same parser.
    const presentation = materialPresentation({ body: link.url, title: "" });
    if (presentation.links[0]?.url !== link.url)
      throw new Error("Remove trailing sentence punctuation from the material link.");
    return link;
  }
  async logout() {
    try {
      if (this.token) await this.fetch("/v1/auth/logout", { method: "POST" });
    } finally {
      this.token = "";
      this.account = null;
      this.clearCache();
    }
    return { signed_out: true };
  }
  async openLink({ id, revision, url }) {
    const result = await this.request(`/v1/items/${id}/open-link`, {
      method: "POST",
      body: { url, expected_revision: revision },
    });
    const safe = externalUrl(result.url);
    await this.openExternal(safe);
    return { opened: true };
  }
}
