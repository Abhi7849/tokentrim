# Metrics

## North Star
**Qualified savings identified per week**: total monthly savings shown in completed reports where savings exceed $1,000/month. It fits a lead-generation tool used a few times a year — daily actives would be a vanity metric here — and it measures exactly the pipeline Meterline can sell into. A report showing $40 of savings is a happy user; a report showing $4,000 is revenue.

## Input metrics
1. **Completed reports per week** (started → results shown). Drives everything; watch completion rate to find form friction.
2. **Email capture rate on results** (target 15%). Measures trust in the numbers.
3. **Share rate** (reports shared / reports completed). The growth loop; each shared report is a landing page with a savings figure.

Supporting: call-booking rate from >$1,000 reports, intake parse success rate (local vs LLM), and lever mix (which savings users actually have).

## Instrument first
Privacy-light, aggregate events only: report_completed (savings band, not exact workload), email_captured, report_shared, cta_clicked. No workload contents leave the browser unless the user submits the lead form. A simple counter endpoint or Plausible-style analytics is enough; do not build a data warehouse for a calculator.

## What number changes direction
If after 1,000 completed reports the email capture rate is under 5%, the numbers are not trusted — fix credibility (sources, methodology, accuracy) before more distribution. If capture is healthy but call-booking from high-savings reports is under 2%, the Meterline offer, not the tool, is the problem. If most reports show under $50 savings, we are reaching hobbyists, not the target user — change channels, not the product.
