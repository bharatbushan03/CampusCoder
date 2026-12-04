import JSZip from 'jszip';
import { uploadToAzureBlob, isAzureStorageConfigured } from './azureStorage';

const ATS_BASE_URL = (process.env.HACKEVAL_ATS_URL || 'http://127.0.0.1:8001').replace(/\/+$/, '');

export interface AtsCriterionScores {
  problem_clarity: number;
  innovation: number;
  technical_depth: number;
  completeness: number;
  impact_viability: number;
  presentation_quality: number;
}

export interface AtsSubmissionResult {
  file_name: string;
  project_title: string;
  team_name: string;
  total_score: number | null;
  verdict: 'Excellent' | 'Strong' | 'Promising' | 'Needs Improvement' | null;
  status: 'completed' | 'partial' | 'failed' | 'skipped';
  summary: string;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  criterion_scores: AtsCriterionScores;
  criterion_justifications: Record<string, string>;
  evidence_checked: number;
  evidence_verified: number;
  adjustments: string[];
  errors: string[];
  document_url?: string | null;
  github_url?: string | null;
  demo_url?: string | null;
  video_url?: string | null;
  tech_stack?: string[];
  rank?: number;
}

export interface AtsEvaluationJobResult {
  job_id: string;
  status: 'completed' | 'failed' | 'partial';
  total: number;
  done: number;
  results: AtsSubmissionResult[];
  report_buffer?: Buffer;
  report_url?: string | null;
  report_filename?: string;
  source: 'integrated_ats';
}

/**
 * Computes weighted total (/100) from 0-10 criterion scores
 * Problem Clarity 15, Innovation 20, Technical Depth 25, Completeness 10, Impact & Viability 20, Presentation Quality 10
 */
export function computeWeightedScore(scores: AtsCriterionScores): number {
  const weighted =
    scores.problem_clarity * 1.5 +
    scores.innovation * 2.0 +
    scores.technical_depth * 2.5 +
    scores.completeness * 1.0 +
    scores.impact_viability * 2.0 +
    scores.presentation_quality * 1.0;
  return Math.round(weighted * 10) / 10;
}

export function computeVerdict(totalScore: number): 'Excellent' | 'Strong' | 'Promising' | 'Needs Improvement' {
  if (totalScore >= 85) return 'Excellent';
  if (totalScore >= 70) return 'Strong';
  if (totalScore >= 55) return 'Promising';
  return 'Needs Improvement';
}

function safeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'submission';
}

/**
 * Builds a ZIP buffer containing each submission document for the HackEval evaluator.
 */
export async function buildSubmissionsZip(
  submissions: Array<{
    id: string;
    project_title: string;
    project_description?: string | null;
    team_name: string;
    document_url?: string | null;
    document_filename?: string | null;
    github_url?: string | null;
    demo_url?: string | null;
    video_url?: string | null;
    tech_stack?: string[];
    track?: string | null;
  }>
): Promise<Buffer> {
  const zip = new JSZip();

  for (const sub of submissions) {
    const filePrefix = [
      safeFilePart(sub.id),
      safeFilePart(sub.team_name || 'Team'),
      safeFilePart(sub.project_title || 'Project'),
    ].join('_');
    let documentAttached = false;

    // The evaluator supports PDF and PPTX. Other/missing documents use the submitted project details.
    if (sub.document_url) {
      try {
        const resp = await fetch(sub.document_url, { signal: AbortSignal.timeout(10000) });
        if (resp.ok) {
          const arrayBuffer = await resp.arrayBuffer();
          const ext = sub.document_filename?.split('.').pop()?.toLowerCase();
          if (ext === 'pdf' || ext === 'pptx') {
            zip.file(`${filePrefix}.${ext}`, Buffer.from(arrayBuffer));
            documentAttached = true;
          }
        }
      } catch (err: any) {
        console.warn(`[ATS] Could not fetch document for ${sub.project_title}:`, err.message);
      }
    }

    // If the deck is unavailable, evaluate only details explicitly supplied in the submission.
    if (!documentAttached) {
      const summaryContent = `# Project Pitch Deck: ${sub.project_title}
Team: ${sub.team_name}
Track: ${sub.track || 'General Innovation'}
Tech Stack: ${(sub.tech_stack || []).join(', ') || 'Full Stack'}
Repository: ${sub.github_url || 'N/A'}
Live Demo: ${sub.demo_url || 'Not provided'}
Video: ${sub.video_url || 'Not provided'}

## Project Description
${sub.project_description || 'No project description was provided.'}
`;
      zip.file(`${filePrefix}_Proposal.txt`, summaryContent);
    }
  }

  return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/**
 * Submits the ZIP to the co-deployed HackEval evaluator.
 */
export async function submitToHackEvalAts(
  zipBuffer: Buffer,
  submissions: Parameters<typeof buildSubmissionsZip>[0]
): Promise<AtsEvaluationJobResult> {
  const formData = new FormData();
  const blob = new Blob([zipBuffer], { type: 'application/zip' });
  formData.append('file', blob, 'submissions.zip');

  const startRes = await fetch(`${ATS_BASE_URL}/jobs`, {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(45000),
  });

  if (!startRes.ok) {
    throw new Error(`HackEval service rejected the evaluation request (${startRes.status}).`);
  }

  const { job_id } = (await startRes.json()) as { job_id: string };
  if (!job_id) {
    throw new Error('HackEval service did not return an evaluation job ID.');
  }

  const timeoutMs = Number(process.env.HACKEVAL_TIMEOUT_MS) || 15 * 60 * 1000;
  const startTime = Date.now();
  let finalJob: any = null;

  while (Date.now() - startTime < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const pollRes = await fetch(`${ATS_BASE_URL}/jobs/${job_id}`, {
      signal: AbortSignal.timeout(15000),
    });

    if (!pollRes.ok) continue;
    const jobData = (await pollRes.json()) as any;
    if (jobData.status === 'completed' || jobData.status === 'failed') {
      finalJob = jobData;
      break;
    }
  }

  if (!finalJob) {
    throw new Error(`HackEval evaluation timed out after ${Math.round(timeoutMs / 60000)} minutes.`);
  }
  if (finalJob.status === 'failed') {
    throw new Error(finalJob.error || 'HackEval evaluation failed.');
  }

  let reportBuffer: Buffer | undefined;
  const reportRes = await fetch(`${ATS_BASE_URL}/jobs/${job_id}/report`, {
    signal: AbortSignal.timeout(20000),
  });
  if (reportRes.ok) {
    reportBuffer = Buffer.from(await reportRes.arrayBuffer());
  }

  const results: AtsSubmissionResult[] = (finalJob.results || []).map((result: any) => {
    const sourceSubmission = submissions.find((submission) =>
      result.file_name?.startsWith(`${safeFilePart(submission.id)}_`)
    );
    const scores = result.criterion_scores || {};
    const total = typeof result.total_score === 'number' ? result.total_score : null;
    const status = ['completed', 'partial', 'failed', 'skipped'].includes(result.status)
      ? result.status
      : 'failed';
    return {
      file_name: result.file_name,
      project_title: sourceSubmission?.project_title || result.project_title || result.file_name,
      team_name: sourceSubmission?.team_name || 'Team',
      total_score: total,
      verdict: result.verdict || (total === null ? null : computeVerdict(total)),
      status,
      summary: result.summary || '',
      strengths: result.strengths || [],
      weaknesses: result.weaknesses || [],
      recommendations: result.recommendations || [],
      criterion_scores: {
        problem_clarity: scores.problem_clarity || 0,
        innovation: scores.innovation || 0,
        technical_depth: scores.technical_depth || 0,
        completeness: scores.completeness || 0,
        impact_viability: scores.impact_viability || 0,
        presentation_quality: scores.presentation_quality || 0,
      },
      criterion_justifications: result.criterion_justifications || {},
      evidence_checked: result.evidence_checked || 0,
      evidence_verified: result.evidence_verified || 0,
      adjustments: result.adjustments || [],
      errors: result.errors || [],
      document_url: sourceSubmission?.document_url || null,
      github_url: sourceSubmission?.github_url || null,
      demo_url: sourceSubmission?.demo_url || null,
      video_url: sourceSubmission?.video_url || null,
      tech_stack: sourceSubmission?.tech_stack || [],
    };
  });

  if (results.length === 0) {
    throw new Error('HackEval completed without evaluating any submission documents.');
  }
  results.sort((a, b) => {
    if (a.total_score === null) return b.total_score === null ? 0 : 1;
    if (b.total_score === null) return -1;
    return b.total_score - a.total_score;
  });
  let rank = 0;
  for (const result of results) {
    if (result.total_score !== null) result.rank = ++rank;
  }

  return {
    job_id,
    status: 'completed',
    total: finalJob.total || results.length,
    done: finalJob.done || results.length,
    results,
    report_buffer: reportBuffer,
    source: 'integrated_ats',
  };
}

/**
 * Builds a valid Microsoft Excel workbook (.xlsx) containing Leaderboard, Details, and Rubric
 */
export async function buildExcelReport(
  hackathonTitle: string,
  results: AtsSubmissionResult[]
): Promise<Buffer> {
  const zip = new JSZip();

  // Sort by total score descending
  const ranked = [...results].sort((a, b) => {
    if (a.total_score === null) return b.total_score === null ? 0 : 1;
    if (b.total_score === null) return -1;
    return b.total_score - a.total_score;
  });
  let rank = 0;
  ranked.forEach((result) => {
    if (result.total_score !== null) result.rank = ++rank;
  });

  const escapeXml = (str: any) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  // 1. [Content_Types].xml
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );

  // 2. _rels/.rels
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  // 3. xl/_rels/workbook.xml.rels
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // 4. xl/workbook.xml
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Leaderboard" sheetId="1" r:id="rId1"/>
    <sheet name="Details &amp; Scores" sheetId="2" r:id="rId2"/>
    <sheet name="Rubric" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`
  );

  // 5. xl/styles.xml
  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><name val="Calibri"/><sz val="11"/></font>
    <font><b/><name val="Calibri"/><sz val="11"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/></border>
  </borders>
  <cellXfs count="2">
    <xf fontId="0" fillId="0" borderId="0"/>
    <xf fontId="1" fillId="0" borderId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`
  );

  // 6. Sheet 1: Leaderboard
  let sheet1Rows = `
    <row r="1">
      <c r="A1" t="inlineStr" s="1"><is><t>Rank</t></is></c>
      <c r="B1" t="inlineStr" s="1"><is><t>Project Title</t></is></c>
      <c r="C1" t="inlineStr" s="1"><is><t>Team Name</t></is></c>
      <c r="D1" t="inlineStr" s="1"><is><t>Total Score (/100)</t></is></c>
      <c r="E1" t="inlineStr" s="1"><is><t>Verdict</t></is></c>
      <c r="F1" t="inlineStr" s="1"><is><t>Problem Clarity (15%)</t></is></c>
      <c r="G1" t="inlineStr" s="1"><is><t>Innovation (20%)</t></is></c>
      <c r="H1" t="inlineStr" s="1"><is><t>Technical Depth (25%)</t></is></c>
      <c r="I1" t="inlineStr" s="1"><is><t>Completeness (10%)</t></is></c>
      <c r="J1" t="inlineStr" s="1"><is><t>Impact &amp; Viability (20%)</t></is></c>
      <c r="K1" t="inlineStr" s="1"><is><t>Presentation (10%)</t></is></c>
      <c r="L1" t="inlineStr" s="1"><is><t>Video Demo (YouTube)</t></is></c>
      <c r="M1" t="inlineStr" s="1"><is><t>Code Repo (GitHub/GitLab)</t></is></c>
      <c r="N1" t="inlineStr" s="1"><is><t>Live Demo</t></is></c>
      <c r="O1" t="inlineStr" s="1"><is><t>Azure Document URL</t></is></c>
    </row>`;

  ranked.forEach((r, idx) => {
    const rowNum = idx + 2;
    sheet1Rows += `
    <row r="${rowNum}">
      <c r="A${rowNum}" t="inlineStr"><is><t>${r.rank ?? '-'}</t></is></c>
      <c r="B${rowNum}" t="inlineStr"><is><t>${escapeXml(r.project_title)}</t></is></c>
      <c r="C${rowNum}" t="inlineStr"><is><t>${escapeXml(r.team_name)}</t></is></c>
      ${r.total_score === null ? '' : `<c r="D${rowNum}"><v>${r.total_score}</v></c>`}
      <c r="E${rowNum}" t="inlineStr"><is><t>${escapeXml(r.verdict || `Not scored (${r.status})`)}</t></is></c>
      ${r.total_score === null ? '' : `<c r="F${rowNum}"><v>${r.criterion_scores.problem_clarity}</v></c>`}
      ${r.total_score === null ? '' : `<c r="G${rowNum}"><v>${r.criterion_scores.innovation}</v></c>`}
      ${r.total_score === null ? '' : `<c r="H${rowNum}"><v>${r.criterion_scores.technical_depth}</v></c>`}
      ${r.total_score === null ? '' : `<c r="I${rowNum}"><v>${r.criterion_scores.completeness}</v></c>`}
      ${r.total_score === null ? '' : `<c r="J${rowNum}"><v>${r.criterion_scores.impact_viability}</v></c>`}
      ${r.total_score === null ? '' : `<c r="K${rowNum}"><v>${r.criterion_scores.presentation_quality}</v></c>`}
      <c r="L${rowNum}" t="inlineStr"><is><t>${escapeXml(r.video_url || 'N/A')}</t></is></c>
      <c r="M${rowNum}" t="inlineStr"><is><t>${escapeXml(r.github_url || 'N/A')}</t></is></c>
      <c r="N${rowNum}" t="inlineStr"><is><t>${escapeXml(r.demo_url || 'N/A')}</t></is></c>
      <c r="O${rowNum}" t="inlineStr"><is><t>${escapeXml(r.document_url || 'N/A')}</t></is></c>
    </row>`;
  });

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheet1Rows}
  </sheetData>
</worksheet>`
  );

  // 7. Sheet 2: Details & Scores
  let sheet2Rows = `
    <row r="1">
      <c r="A1" t="inlineStr" s="1"><is><t>Project</t></is></c>
      <c r="B1" t="inlineStr" s="1"><is><t>Team</t></is></c>
      <c r="C1" t="inlineStr" s="1"><is><t>Summary</t></is></c>
      <c r="D1" t="inlineStr" s="1"><is><t>Strengths</t></is></c>
      <c r="E1" t="inlineStr" s="1"><is><t>Weaknesses</t></is></c>
      <c r="F1" t="inlineStr" s="1"><is><t>Recommendations</t></is></c>
      <c r="G1" t="inlineStr" s="1"><is><t>Video Demo (YouTube)</t></is></c>
      <c r="H1" t="inlineStr" s="1"><is><t>GitHub URL</t></is></c>
      <c r="I1" t="inlineStr" s="1"><is><t>Demo URL</t></is></c>
      <c r="J1" t="inlineStr" s="1"><is><t>Azure Document URL</t></is></c>
    </row>`;

  ranked.forEach((r, idx) => {
    const rowNum = idx + 2;
    sheet2Rows += `
    <row r="${rowNum}">
      <c r="A${rowNum}" t="inlineStr"><is><t>${escapeXml(r.project_title)}</t></is></c>
      <c r="B${rowNum}" t="inlineStr"><is><t>${escapeXml(r.team_name)}</t></is></c>
      <c r="C${rowNum}" t="inlineStr"><is><t>${escapeXml(r.summary)}</t></is></c>
      <c r="D${rowNum}" t="inlineStr"><is><t>${escapeXml(r.strengths.join('; '))}</t></is></c>
      <c r="E${rowNum}" t="inlineStr"><is><t>${escapeXml(r.weaknesses.join('; '))}</t></is></c>
      <c r="F${rowNum}" t="inlineStr"><is><t>${escapeXml(r.recommendations.join('; '))}</t></is></c>
      <c r="G${rowNum}" t="inlineStr"><is><t>${escapeXml(r.video_url || 'N/A')}</t></is></c>
      <c r="H${rowNum}" t="inlineStr"><is><t>${escapeXml(r.github_url || 'N/A')}</t></is></c>
      <c r="I${rowNum}" t="inlineStr"><is><t>${escapeXml(r.demo_url || 'N/A')}</t></is></c>
      <c r="J${rowNum}" t="inlineStr"><is><t>${escapeXml(r.document_url || 'N/A')}</t></is></c>
    </row>`;
  });

  zip.file(
    'xl/worksheets/sheet2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheet2Rows}
  </sheetData>
</worksheet>`
  );

  // 8. Sheet 3: Rubric
  const sheet3Rows = `
    <row r="1"><c r="A1" t="inlineStr" s="1"><is><t>Criterion</t></is></c><c r="B1" t="inlineStr" s="1"><is><t>Weight (%)</t></is></c><c r="C1" t="inlineStr" s="1"><is><t>Description</t></is></c></row>
    <row r="2"><c r="A2" t="inlineStr"><is><t>Problem Clarity</t></is></c><c r="B2"><v>15</v></c><c r="C2" t="inlineStr"><is><t>How clearly the problem is identified, framed, and scoped.</t></is></c></row>
    <row r="3"><c r="A3" t="inlineStr"><is><t>Innovation</t></is></c><c r="B3"><v>20</v></c><c r="C3" t="inlineStr"><is><t>Novelty and creative differentiation of the proposed approach.</t></is></c></row>
    <row r="4"><c r="A4" t="inlineStr"><is><t>Technical Depth</t></is></c><c r="B4"><v>25</v></c><c r="C4" t="inlineStr"><is><t>Complexity, architecture resilience, code quality, and execution.</t></is></c></row>
    <row r="5"><c r="A5" t="inlineStr"><is><t>Completeness</t></is></c><c r="B5"><v>10</v></c><c r="C5" t="inlineStr"><is><t>End-to-end functionality, test coverage, and documentation.</t></is></c></row>
    <row r="6"><c r="A6" t="inlineStr"><is><t>Impact &amp; Viability</t></is></c><c r="B6"><v>20</v></c><c r="C6" t="inlineStr"><is><t>Practical usefulness, market or campus relevance, and scalability.</t></is></c></row>
    <row r="7"><c r="A7" t="inlineStr"><is><t>Presentation Quality</t></is></c><c r="B7"><v>10</v></c><c r="C7" t="inlineStr"><is><t>Pitch deck clarity, UX design, and demonstration quality.</t></is></c></row>
    <row r="9"><c r="A9" t="inlineStr" s="1"><is><t>Verdict Scale</t></is></c><c r="B9" t="inlineStr" s="1"><is><t>Threshold</t></is></c></row>
    <row r="10"><c r="A10" t="inlineStr"><is><t>Excellent</t></is></c><c r="B10" t="inlineStr"><is><t>&gt;= 85%</t></is></c></row>
    <row r="11"><c r="A11" t="inlineStr"><is><t>Strong</t></is></c><c r="B11" t="inlineStr"><is><t>&gt;= 70%</t></is></c></row>
    <row r="12"><c r="A12" t="inlineStr"><is><t>Promising</t></is></c><c r="B12" t="inlineStr"><is><t>&gt;= 55%</t></is></c></row>
    <row r="13"><c r="A13" t="inlineStr"><is><t>Needs Improvement</t></is></c><c r="B13" t="inlineStr"><is><t>&lt; 55%</t></is></c></row>`;

  zip.file(
    'xl/worksheets/sheet3.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheet3Rows}
  </sheetData>
</worksheet>`
  );

  return await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
  });
}

/**
 * Main evaluation orchestrator:
 * Gathers submissions, packages documents, passes them to the integrated HackEval service, generates the Excel report,
 * and saves the report to Microsoft Azure Blob Storage.
 */
export async function evaluateHackathonSubmissions(
  hackathonId: string,
  hackathonSlug: string,
  submissions: Array<{
    id: string;
    project_title: string;
    project_description?: string | null;
    team_name: string;
    document_url?: string | null;
    document_filename?: string | null;
    github_url?: string | null;
    demo_url?: string | null;
    video_url?: string | null;
    tech_stack?: string[];
    track?: string | null;
  }>
): Promise<AtsEvaluationJobResult> {
  if (submissions.length === 0) {
    throw new Error('No submissions found to evaluate.');
  }

  // 1. Build ZIP of all idea documents
  const zipBuffer = await buildSubmissionsZip(submissions);

  const evalResult = await submitToHackEvalAts(zipBuffer, submissions);

  // 4. Ensure Excel report buffer exists
  if (!evalResult.report_buffer) {
    evalResult.report_buffer = await buildExcelReport(hackathonSlug, evalResult.results);
  }

  // 5. Store Excel report in Microsoft Azure Blob Storage
  const reportFilename = `evaluation_${hackathonSlug}_${Date.now()}.xlsx`;
  let reportUrl: string | null = null;

  if (isAzureStorageConfigured() && evalResult.report_buffer) {
    try {
      reportUrl = await uploadToAzureBlob(
        'hackathon-reports',
        `reports/${reportFilename}`,
        evalResult.report_buffer,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    } catch (e: any) {
      console.warn('[ATS] Azure upload for Excel report failed:', e.message);
    }
  }

  evalResult.report_url = reportUrl;
  evalResult.report_filename = reportFilename;

  return evalResult;
}
