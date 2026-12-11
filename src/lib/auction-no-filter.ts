export function matchesAuctionNoFilter(
  auctionNo: string,
  year: string,
  caseNo: string,
) {
  const digits = caseNo.replace(/[^0-9]/g, "");
  if (!year && !digits) return true;

  const normalized = auctionNo.replace(/\s/g, "");
  if (!normalized) return false;

  // 번호는 정확히 일치해야 한다(1202로 12028·21202는 나오지 않는다).
  if (digits) {
    return new RegExp(`${year || "\\d{4}"}타경${digits}(?!\\d)`).test(normalized);
  }
  return normalized.startsWith(`${year}타경`) || normalized.startsWith(year);
}

export function formatAuctionNoFilterLabel(year: string, caseNo: string) {
  const digits = caseNo.replace(/[^0-9]/g, "");
  if (!year && !digits) return null;
  if (year && digits) return `${year}타경${digits}`;
  if (year) return `${year}타경`;
  return digits;
}
