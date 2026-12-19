import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import * as XLSX from 'xlsx';
import { Company, Report } from '../types/database';
import { formatDurationLabel } from './validation';

function escapeHtml(val?: string | number | null): string {
  if (val === null || val === undefined) return '—';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildSingleReportPdfHtml(params: {
  report: Report;
  company: Company | null | undefined;
  logoSignedUrl?: string | null;
  photoSignedUrls?: { url: string; description?: string | null }[];
}): string {
  const { report, company, logoSignedUrl, photoSignedUrls = [] } = params;
  const empName = report.profiles?.full_name ?? 'Employee';
  const empCode = report.profiles?.employee_id ?? '—';
  const deptName = report.profiles?.departments?.department_name ?? 'General';
  const reviews = report.report_reviews ?? [];

  const photosHtml =
    photoSignedUrls.length > 0
      ? `<div class="section">
          <h3>Attached Work / Visit Photos (${photoSignedUrls.length})</h3>
          <div class="photos-grid">
            ${photoSignedUrls
              .map(
                (p) => `
              <div class="photo-card">
                <img src="${escapeHtml(p.url)}" />
                <p>${escapeHtml(p.description || 'Report attachment')}</p>
              </div>`
              )
              .join('')}
          </div>
        </div>`
      : '';

  const reviewsHtml =
    reviews.length > 0
      ? `<div class="section">
          <h3>Manager / Company Admin Feedback</h3>
          ${reviews
            .map(
              (rev) => `
            <div class="review-box">
              <strong>${escapeHtml(rev.profiles?.full_name ?? 'Company Admin')}</strong>
              <span class="badge">${escapeHtml(rev.review_status.replace('_', ' '))}</span>
              <p>${escapeHtml(rev.comments)}</p>
              <small>${new Date(rev.created_at).toLocaleString()}</small>
            </div>`
            )
            .join('')}
        </div>`
      : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 18mm; }
    body { font-family: Helvetica, Arial, sans-serif; color: #0F172A; font-size: 12px; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #102B50; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo { width: 52px; height: 52px; border-radius: 8px; object-fit: cover; }
    .company-name { font-size: 18px; font-weight: bold; color: #102B50; margin: 0; }
    .company-addr { font-size: 10px; color: #475569; margin: 2px 0 0 0; }
    .meta-right { text-align: right; font-size: 11px; }
    .report-id { font-weight: bold; color: #2563EB; font-size: 13px; }
    .badge { display: inline-block; background: #EFF6FF; color: #102B50; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: bold; text-transform: uppercase; }
    .grid { display: table; width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    .row { display: table-row; }
    .cell { display: table-cell; width: 50%; padding: 6px 8px; border: 1px solid #E2E8F0; vertical-align: top; }
    .label { font-size: 10px; text-transform: uppercase; color: #64748B; font-weight: bold; }
    .val { font-size: 12px; color: #0F172A; margin-top: 2px; }
    .section { margin-top: 14px; page-break-inside: avoid; }
    .section h3 { background: #102B50; color: #FFFFFF; padding: 6px 10px; font-size: 12px; margin: 0 0 8px 0; border-radius: 4px; }
    .photos-grid { display: flex; flex-wrap: wrap; gap: 10px; }
    .photo-card { width: 47%; border: 1px solid #E2E8F0; padding: 6px; border-radius: 6px; }
    .photo-card img { width: 100%; height: 150px; object-fit: cover; border-radius: 4px; }
    .photo-card p { font-size: 10px; color: #475569; margin: 4px 0 0 0; }
    .review-box { border: 1px solid #CBD5E1; background: #F8FAFC; padding: 8px; border-radius: 6px; margin-bottom: 6px; }
    .footer { margin-top: 20px; border-top: 1px solid #CBD5E1; padding-top: 8px; font-size: 10px; color: #64748B; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${logoSignedUrl ? `<img class="logo" src="${escapeHtml(logoSignedUrl)}" />` : ''}
      <div>
        <p class="company-name">${escapeHtml(company?.company_name ?? 'EMPLOYE REPORT')}</p>
        <p class="company-addr">${escapeHtml(company?.address)}, ${escapeHtml(company?.city)}, ${escapeHtml(company?.state)}, ${escapeHtml(company?.country)}</p>
      </div>
    </div>
    <div class="meta-right">
      <div class="report-id">${escapeHtml(report.report_code ?? report.id.slice(0, 8))}</div>
      <div>Date: ${escapeHtml(report.report_date)}</div>
      <div class="badge">${escapeHtml(report.status.replace('_', ' '))}</div>
    </div>
  </div>

  <div class="section">
    <h3>Employee & Submission Information</h3>
    <div class="grid">
      <div class="row">
        <div class="cell"><div class="label">Employee Name</div><div class="val">${escapeHtml(empName)}</div></div>
        <div class="cell"><div class="label">Employee ID</div><div class="val">${escapeHtml(empCode)}</div></div>
      </div>
      <div class="row">
        <div class="cell"><div class="label">Department</div><div class="val">${escapeHtml(deptName)}</div></div>
        <div class="cell"><div class="label">Submitted At</div><div class="val">${report.submitted_at ? new Date(report.submitted_at).toLocaleString() : 'Draft'}</div></div>
      </div>
    </div>
  </div>

  <div class="section">
    <h3>Work Details</h3>
    <div class="grid">
      <div class="row">
        <div class="cell"><div class="label">Report Title</div><div class="val">${escapeHtml(report.report_title)}</div></div>
        <div class="cell"><div class="label">Category & Duration</div><div class="val">${escapeHtml(report.work_category)} (${escapeHtml(report.start_time)} - ${escapeHtml(report.end_time)} / ${formatDurationLabel(report.total_duration_minutes)})</div></div>
      </div>
      <div class="row">
        <div class="cell"><div class="label">Today's Work Summary</div><div class="val">${escapeHtml(report.work_summary)}</div></div>
        <div class="cell"><div class="label">Detailed Description</div><div class="val">${escapeHtml(report.work_description)}</div></div>
      </div>
    </div>
  </div>

  <div class="section">
    <h3>Customer / Dealer Visit Details</h3>
    <div class="grid">
      <div class="row">
        <div class="cell"><div class="label">Customer / Dealer Name</div><div class="val">${escapeHtml(report.customer_name)}</div></div>
        <div class="cell"><div class="label">Contact Person & Phone</div><div class="val">${escapeHtml(report.contact_person)} (${escapeHtml(report.customer_phone)})</div></div>
      </div>
      <div class="row">
        <div class="cell"><div class="label">Visit Address</div><div class="val">${escapeHtml(report.visit_address)}</div></div>
        <div class="cell"><div class="label">Purpose & Products Discussed</div><div class="val">${escapeHtml(report.visit_purpose)} | ${escapeHtml(report.products_discussed)}</div></div>
      </div>
      <div class="row">
        <div class="cell"><div class="label">Order Received</div><div class="val">${report.order_received ? `Yes (${escapeHtml(report.order_value ?? 'N/A')})` : 'No'}</div></div>
        <div class="cell"><div class="label">Follow-up Required</div><div class="val">${report.followup_required ? `Yes (${escapeHtml(report.followup_date)})` : 'No'}</div></div>
      </div>
    </div>
  </div>

  <div class="section">
    <h3>Daily Achievement & Plan</h3>
    <div class="grid">
      <div class="row">
        <div class="cell"><div class="label">Today's Target</div><div class="val">${escapeHtml(report.daily_target)}</div></div>
        <div class="cell"><div class="label">Today's Achievement</div><div class="val">${escapeHtml(report.achievement)}</div></div>
      </div>
      <div class="row">
        <div class="cell"><div class="label">Pending Work / Challenges</div><div class="val">${escapeHtml(report.pending_work)} | ${escapeHtml(report.challenges)}</div></div>
        <div class="cell"><div class="label">Tomorrow's Planned Work</div><div class="val">${escapeHtml(report.tomorrow_plan)}</div></div>
      </div>
    </div>
  </div>

  ${
    report.latitude && report.longitude
      ? `<p><strong>GPS Visit Location:</strong> ${report.latitude.toFixed(5)}, ${report.longitude.toFixed(5)} (${escapeHtml(report.location_address)})</p>`
      : ''
  }

  ${photosHtml}
  ${reviewsHtml}

  <div class="footer">
    Generated by EMPLOYE REPORT • Every Employee. Every Activity. One Report.
  </div>
</body>
</html>`;
}

export async function exportReportToPdf(params: {
  report: Report;
  company: Company | null | undefined;
  logoSignedUrl?: string | null;
  photoSignedUrls?: { url: string; description?: string | null }[];
}): Promise<void> {
  const html = buildSingleReportPdfHtml(params);
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const printWin = window.open('', '_blank', 'width=900,height=700');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(html);
      printWin.document.close();
      printWin.focus();
      setTimeout(() => printWin.print(), 300);
      return;
    }
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  }
}

export function buildReportsExcelRows(reports: Report[]) {
  return reports.map((r) => ({
    'Report ID': r.report_code ?? r.id.slice(0, 8),
    'Employee Name': r.profiles?.full_name ?? '',
    'Employee ID': r.profiles?.employee_id ?? '',
    Department: r.profiles?.departments?.department_name ?? 'General',
    'Report Date': r.report_date,
    'Customer Name': r.customer_name ?? '',
    'Visit Details': [r.visit_purpose, r.visit_address, r.products_discussed].filter(Boolean).join(' | '),
    'Work Summary': r.work_summary,
    Achievement: r.achievement ?? '',
    'Order Received': r.order_received ? `Yes (${r.order_value ?? ''})` : 'No',
    Status: r.status.replace('_', ' ').toUpperCase(),
    'Submission Time': r.submitted_at ? new Date(r.submitted_at).toLocaleString() : 'Draft',
  }));
}

export async function exportReportsToExcel(reports: Report[], filePrefix = 'employe-reports'): Promise<void> {
  const rows = buildReportsExcelRows(reports);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Daily Reports');

  const now = new Date();
  const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const fileName = `${filePrefix}-${localDate}.xlsx`;

  if (Platform.OS === 'web') {
    XLSX.writeFile(workbook, fileName);
    return;
  }

  const base64 = XLSX.write(workbook, { type: 'base64', bookType: 'xlsx' });
  const file = new FileSystem.File(FileSystem.Paths.cache, fileName);
  file.write(base64, { encoding: 'base64' });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      dialogTitle: 'Export Reports to Excel',
    });
  }
}
