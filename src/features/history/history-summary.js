export function summarizeTransactions(rows) {
  return rows.reduce(
    (totals, row) => {
      if (row.type === "income") totals.income += row.amountMinor;
      else totals.expenses += row.shareMinor ?? row.amountMinor;
      totals.net = totals.income - totals.expenses;
      return totals;
    },
    { income: 0, expenses: 0, net: 0 },
  );
}
