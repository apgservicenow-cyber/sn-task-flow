// This assessment maps the financial return to a set of buckets from 1 - 10. Adjust the ranges to suit your needs
// $750,001 - above    - 10
// $500,001 - $750,000 - 9
// $250,001 - $500,000 - 8
// $100,001 - $250,000 - 6
// $50,001 - $100,000  - 4
// $1 - $50,000        - 2
// $0                  - 1
var gr = new GlideRecord('dmn_demand');
if (gr.get(primary)) {
   if (gr.investment_type != 'other_non_financial') {
      if (gr.financial_return > 1000000)
         scaled_result = 10;
      else if (gr.financial_return > 750000 && gr.financial_return <= 1000000)
         scaled_result = 9;
      else if (gr.financial_return > 500000 && gr.financial_return <= 750000)
         scaled_result = 8;
      else if (gr.financial_return > 250000 && gr.financial_return <= 500000)
         scaled_result = 6;
      else if (gr.financial_return > 100000 && gr.financial_return <= 250000)
         scaled_result = 4;
      else if (gr.financial_return > 50000 && gr.financial_return <= 100000)
         scaled_result = 2;
      else
         scaled_result = 1;

      actual_result = gr.financial_return;
   }
}