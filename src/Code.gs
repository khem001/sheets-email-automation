/** V4.6 diagnostic: isolated private web response. No sending or data access. */
function doGet() {
  return HtmlService.createHtmlOutput('SBR V4.6 BASELINE OK');
}
// Existing edit events are intentionally ignored during isolation.
function handleApprovalEdit(e) {}
