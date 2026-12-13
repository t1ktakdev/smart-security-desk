// Synthetic no-network contract; keep the fixture isolated.
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const assert = require("node:assert/strict");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "desk-fixture-"));
const fixturePath = path.join(tmp, "demo.json");
process.env.DB_PATH = fixturePath;
process.on("exit", () => {
  if (fs.existsSync(fixturePath)) fs.unlinkSync(fixturePath);
  fs.rmdirSync(tmp);
});
const seed = {cameras:[{id:"CAM-01", name:"Fixture", location:"Lab", status:"online", previewUrl:""}],incidents:[],events:[]};
fs.writeFileSync(process.env.DB_PATH, JSON.stringify(seed));
const {app}=require("../server.js");
function call(method, routePath, body, params={}, query={}) {
 const entry=app.router.stack.find(x=>x.route?.path===routePath && x.route.methods[method]);
 assert.ok(entry);
 let code=200, data;
 const res={status(n){code=n;return this;},json(o){data=o;return this;}};
 entry.route.stack[0].handle({body,params,query},res);
 return {code,data};
}
assert.equal(call("get","/api/health").data.status,"ok");
assert.equal(call("get","/api/cameras").data.length,1);
const query = (filter) => call("get", "/api/events", null, {}, filter);
assert.deepEqual(query({limit:"1"}).data, {items:[],total:0});
seed.events = [1, 3, 2].map(id => ({
  id, cameraId: "CAM-01", severity: id === 2 ? "medium" : "low",
  createdAt: "2026-10-01T12:00:00.000Z", message: "Sample"
}));
fs.writeFileSync(fixturePath, JSON.stringify(seed));
assert.deepEqual(query({}).data.map(item => item.id), [3, 2, 1]);
const limited = query({limit:"1", severity:"low"});
assert.equal(limited.data.total, 2);
assert.deepEqual(limited.data.items.map(item => item.id), [3]);
assert.equal(query({limit:"100"}).data.items.length, 3);
for (const limit of ["", "0", "-1", "1.2", "101", ["1", "2"]]) {
  assert.equal(query({limit}).code, 400);
}
console.log("PASS empty, legacy, bounded, filtered, equal timestamps and invalid counts");
const first=call("post","/api/incidents",{title:"Synthetic",cameraId:"CAM-01",severity:"medium",description:"Training"});
assert.equal(first.code,201);assert.equal(first.data.status,"new");
for (const status of ["in_progress","resolved"]) {
 const changed=call("patch","/api/incidents/:id",{status},{id:String(first.data.id)});
 assert.equal(changed.data.status,status);
}
assert.equal(JSON.parse(fs.readFileSync(process.env.DB_PATH,'utf8')).incidents[0].status,"resolved");
console.log("PASS handlers and persistence, no sockets");
{
 seed.events = Array.from({length:150000}, (_,i)=>({id:i+1}));
 fs.writeFileSync(process.env.DB_PATH, JSON.stringify(seed));
 const next=call("post","/api/events",{type:"motion",cameraId:"CAM-01",severity:"low",message:"fixture"});
 assert.equal(next.code,201);assert.equal(next.data.id,150001);
 console.log("PASS 150000 synthetic IDs -> 150001");
}
