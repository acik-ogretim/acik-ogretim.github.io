// One lossless wire projection of the existing v1 inventory.
const statuses = ["veri yok", "yok", "kısmi", "var"];
const unitFlags = ["book", "summary", "workbook", "text", "audio", "transcript"];
export function encodeInventory(inventory) {
  const metricKeys = Object.keys(inventory.rows[0]?.metrics ?? {});
  const departments = [], departmentIndex = new Map(), universities = {};
  const rows = inventory.rows.map((r) => {
    universities[r.university] = r.universityName;
    const refs = r.departments.map((d) => {
      const key = JSON.stringify([r.university,d]);
      if (!departmentIndex.has(key)) {
        departmentIndex.set(key, departments.length);
        departments.push(d);
      }
      return departmentIndex.get(key);
    });
    return [r.university,r.course,r.name,r.code ?? null,refs,r.expected,r.updated,r.recent,
      metricKeys.map(k => [statuses.indexOf(r.metrics[k].status),r.metrics[k].count,r.metrics[k].total]),
      r.exams,r.units.map(u => [u.no,u.title,unitFlags.reduce((mask,k,i)=>mask+(u[k]?1<<i:0),u.supplemental?64:0),u.questions,u.explained]),
      r.videos,r.studyUrl,r.examUrl];
  });
  return {version:2,generated:inventory.generated,sources:inventory.sources,metricKeys,universities,departments,rows};
}
export function decodeInventory(value) {
  if (!value || value.version !== 2 || !Array.isArray(value.rows) || !Array.isArray(value.departments) || !Array.isArray(value.metricKeys)) throw new Error("Invalid compact inventory");
  const rows = value.rows.map(row => {
    if (!Array.isArray(row) || row.length !== 14) throw new Error("Invalid compact row");
    const [university,course,name,code,refs,expected,updated,recent,metrics,exams,units,videos,studyUrl,examUrl] = row;
    if (metrics.length !== value.metricKeys.length || !value.universities[university]) throw new Error("Invalid compact metrics");
    return {id:university+"/"+course,university,universityName:value.universities[university],course,name,...(code!==null?{code}:{}),
      departments:refs.map(i=>{if(!value.departments[i])throw new Error("Invalid compact department");return value.departments[i]}),expected,updated,recent,
      metrics:Object.fromEntries(value.metricKeys.map((k,i)=>{const [status,count,total]=metrics[i];if(!statuses[status])throw new Error("Invalid compact status");return [k,{status:statuses[status],count,total}]})),
      exams,units:units.map(([no,title,mask,questions,explained])=>({no,title,...Object.fromEntries(unitFlags.map((k,i)=>[k,Boolean(mask&(1<<i))])),...(mask&64?{supplemental:true}:{}),questions,explained})),videos,studyUrl,examUrl};
  });
  return {version:1,generated:value.generated,sources:value.sources,rows};
}
