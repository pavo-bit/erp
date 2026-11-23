"use client";

import { useEffect,useState } from "react";
import { Archive,CalendarClock,Database,Eye,FileText,RefreshCw,ShieldAlert,ShieldCheck } from "lucide-react";
import { apiCall,useDataRetentionPolicies,useSchools } from "@/lib/api";
import { EmptyState,PageIntro,Panel,StatusPill } from "@/components/PlatformUI";

interface SchoolOption{id:string;name:string;code?:string;}
interface RetentionPolicy{id:string;schoolId:string;entityName:string;retentionDays:number;action:string;isActive?:boolean;createdAt?:string;}
interface PreviewResult{policyId:string;schoolId:string;entityName:string;action:string;thresholdDate:string;matchedCount:number;deletedCount:number;dryRun:boolean;status:string;}

export default function GovernanceDashboard(){
  const {data:schoolsData,error:schoolsError,isLoading:schoolsLoading}=useSchools();
  const schools:SchoolOption[]=Array.isArray(schoolsData)?schoolsData:[];
  const [schoolId,setSchoolId]=useState("");
  const [entityName,setEntityName]=useState("AuditLog");
  const [retentionDays,setRetentionDays]=useState(365);
  const [isSaving,setIsSaving]=useState(false);
  const [isPreviewing,setIsPreviewing]=useState(false);
  const [previewResults,setPreviewResults]=useState<PreviewResult[]|null>(null);

  useEffect(()=>{if(!schoolId&&schools.length>0)setSchoolId(schools[0].id);},[schoolId,schools]);
  const {data:policiesData,error:policiesError,isLoading:policiesLoading,mutate}=useDataRetentionPolicies(schoolId||undefined);
  const policies:RetentionPolicy[]=Array.isArray(policiesData)?policiesData:[];
  const selectedSchool=schools.find(school=>school.id===schoolId);

  const createPolicy=async(event:React.FormEvent)=>{
    event.preventDefault();
    if(!schoolId||!Number.isInteger(retentionDays)||retentionDays<1||retentionDays>3650)return;
    const approved=window.confirm("Create a PURGE retention policy for "+(selectedSchool?.name||"this school")+"?\n\nThis saves a policy only. It does not delete records now. A separate operator-controlled execution is required.");
    if(!approved)return;
    setIsSaving(true);
    try{
      await apiCall("/api/v1/admin/governance-workflows/retention-policies","POST",{schoolId,entityName,retentionDays,action:"PURGE"});
      toast("Retention policy created. No records were deleted.");
      setPreviewResults(null);
      await mutate();
    }catch(error){toast(error instanceof Error?error.message:"Unable to create retention policy");}
    finally{setIsSaving(false);}
  };
  const preview=async()=>{
    if(!schoolId)return;
    setIsPreviewing(true);
    try{
      const result=await apiCall("/api/v1/admin/governance-workflows/retention-policies/execute","POST",{schoolId,dryRun:true});
      setPreviewResults(Array.isArray(result)?result as PreviewResult[]:[]);
    }catch(error){toast(error instanceof Error?error.message:"Retention preview failed");setPreviewResults(null);}
    finally{setIsPreviewing(false);}
  };

  return(
    <div className="space-y-6">
      <PageIntro eyebrow="Trust & governance" title="Data Governance" description="Review tenant-scoped retention policies and preview their impact before any separately authorised execution."/>
      <div className="sa-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f3ede5] text-[#806144]"><ShieldCheck className="h-5 w-5"/></div><div><div className="text-[12px] font-bold text-[#40362d]">Tenant-scoped retention controls</div><div className="mt-0.5 text-[10px] text-[#8d8174]">The backend requires a school context for reading and creating policies.</div></div></div>
        <div className="flex items-center gap-2"><label htmlFor="governance-school" className="text-[10px] font-semibold text-[#817568]">School</label><select id="governance-school" className="sa-input min-w-[220px] sm:w-auto" value={schoolId} onChange={event=>{setSchoolId(event.target.value);setPreviewResults(null);}}>
          {schools.length===0?<option value="">No school options</option>:null}{schools.map(school=><option key={school.id} value={school.id}>{school.name}</option>)}
        </select></div>
      </div>
      {(schoolsError||policiesError)?<div className="rounded-xl border border-[#ead4cd] bg-[#fff7f5] px-4 py-3 text-[12px] text-[#9a5146]">{schoolsError?"School directory could not be loaded. ":""}{policiesError?"Retention policies could not be loaded.":""}</div>:null}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[.9fr_1.35fr]">
        <Panel title="Create retention policy" description="Only supported retention entities and PURGE policies are offered by the current service.">
          <form onSubmit={createPolicy} className="space-y-4">
            <div><label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wide text-[#887c70]">Target entity</label><select className="sa-input" value={entityName} onChange={event=>setEntityName(event.target.value)}><option value="AuditLog">Audit log</option><option value="VisitorLog">Visitor log</option></select></div>
            <div><label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wide text-[#887c70]">Retention period (days)</label><input className="sa-input" type="number" min={1} max={3650} step={1} value={retentionDays} onChange={event=>setRetentionDays(Number(event.target.value))}/><p className="mt-1 text-[10px] text-[#998d80]">Allowed range: 1–3,650 days.</p></div>
            <div className="rounded-xl border border-[#eee4d8] bg-[#faf8f5] p-3 text-[10px] leading-5 text-[#84776a]">Creating a policy does not delete data. Archive is not offered because the current retention service reports archive storage as unsupported.</div>
            <button type="submit" disabled={!schoolId||isSaving||schoolsLoading} className="sa-primary-button w-full disabled:cursor-not-allowed disabled:opacity-50">{isSaving?<RefreshCw className="h-3.5 w-3.5 animate-spin"/>:<ShieldAlert className="h-3.5 w-3.5"/>} Save policy</button>
          </form>
        </Panel>
        <Panel title="Configured policies" description={selectedSchool?"Policies configured for "+selectedSchool.name+".":"Select a school to view its policies."}
          action={<button type="button" onClick={()=>mutate()} disabled={!schoolId} className="sa-secondary-button !min-h-[32px] !px-3"><RefreshCw className={"h-3 w-3 "+(policiesLoading?"animate-spin":"")}/> Refresh</button>} bodyClassName="p-0">
          {schoolsLoading||policiesLoading?<div className="p-8 text-center text-[11px] text-[#928679]">Loading retention policies…</div>
            :!schoolId?<EmptyState icon={Database} title="School selection required" description="A school scope is required by the current retention policy API."/>
            :policiesError?<div className="p-6 text-[12px] text-[#9a5146]">Unable to load policies for this school.</div>
            :policies.length===0?<EmptyState icon={FileText} title="No policies configured for this school" description="Create a policy to define which supported records are eligible for retention processing."/>
            :<div className="sa-table-wrap"><table className="sa-table"><thead><tr><th>Entity</th><th>Retention</th><th>Action</th><th>Status</th></tr></thead><tbody>
              {policies.map(policy=><tr key={policy.id}><td className="font-semibold text-[#4b3b2b]">{policy.entityName}</td><td>{policy.retentionDays.toLocaleString("en-IN")} days</td><td>{policy.action}</td><td><StatusPill status={policy.isActive===false?"DISABLED":"ACTIVE"}/></td></tr>)}
            </tbody></table></div>}
        </Panel>
      </div>

      <Panel title="Dry-run preview" description="Runs the retention service in preview mode. No records are modified."
        action={<button type="button" onClick={preview} disabled={!schoolId||isPreviewing} className="sa-secondary-button disabled:opacity-50">{isPreviewing?<RefreshCw className="h-3.5 w-3.5 animate-spin"/>:<Eye className="h-3.5 w-3.5"/>} Preview policy impact</button>}>
        {previewResults===null?<EmptyState icon={CalendarClock} title="No preview generated" description="Choose a school and preview the configured policies to see how many records would match."/>
          :previewResults.length===0?<EmptyState icon={Archive} title="No active policies to preview" description="The retention service returned no active policies for this school."/>
          :<div className="sa-table-wrap"><table className="sa-table"><thead><tr><th>Entity</th><th>Cut-off date</th><th>Matching records</th><th>Deleted</th><th>Result</th></tr></thead><tbody>
            {previewResults.map(result=><tr key={result.policyId}><td className="font-semibold">{result.entityName}</td><td>{new Date(result.thresholdDate).toLocaleDateString("en-IN")}</td><td className="font-bold tabular-nums">{result.matchedCount.toLocaleString("en-IN")}</td><td className="tabular-nums">{result.deletedCount.toLocaleString("en-IN")}</td><td><StatusPill status={result.status}/></td></tr>)}
          </tbody></table></div>}
      </Panel>
    </div>
  );
}
