// Collapse split-fill Form 4 lines that share filing, date, and side.

function finitePositive(n) {
  return n != null && Number.isFinite(n) && n > 0;
}

export function aggregateSplitFills(transactions) {
  const groups = new Map();
  for (const tx of transactions || []) {
    if (!tx || (tx.side !== 'buy' && tx.side !== 'sell')) continue;
    const key = [
      tx.accessionNumber || '',
      tx.transactionDate || '',
      tx.side,
      tx.insiderName || '',
    ].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(tx);
  }

  const rows = [];
  for (const lines of groups.values()) {
    const first = lines[0];
    let shares = 0;
    let pricedShares = 0;
    let value = 0;
    let sawShares = false;
    let sawPrice = false;
    let post = null;
    for (const line of lines) {
      if (line.shares != null && Number.isFinite(line.shares)) {
        shares += line.shares;
        sawShares = true;
      }
      if (finitePositive(line.pricePerShare) && finitePositive(line.shares)) {
        pricedShares += line.shares;
        value += line.shares * line.pricePerShare;
        sawPrice = true;
      }
      if (line.postTransactionShares != null && Number.isFinite(line.postTransactionShares)) {
        post = line.postTransactionShares;
      }
    }
    const pricePerShare = sawPrice && pricedShares > 0 ? value / pricedShares : null;
    const totalValue = sawPrice ? value : null;
    rows.push({
      id: `${first.accessionNumber || 'na'}:${first.transactionDate || 'na'}:${first.side}:${first.insiderName || 'na'}`,
      ticker: first.ticker,
      companyName: first.companyName,
      cik: first.cik,
      insiderName: first.insiderName,
      role: first.role,
      side: first.side,
      transactionDate: first.transactionDate,
      filingDate: first.filingDate,
      shares: sawShares ? shares : null,
      pricePerShare,
      totalValue,
      postTransactionShares: post,
      is10b51: Boolean(first.is10b51),
      accessionNumber: first.accessionNumber,
      filingUrl: first.filingUrl,
      fillCount: lines.length,
    });
  }

  rows.sort((a, b) => {
    const date = String(b.transactionDate || '').localeCompare(String(a.transactionDate || ''));
    if (date) return date;
    return String(b.filingDate || '').localeCompare(String(a.filingDate || ''));
  });
  return rows;
}
