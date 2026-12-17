// High - 10
// Medium - 5
// Low - 1
var gr = new GlideRecord('dmn_demand');
if (gr.get(primary)) {
   if (gr.investment_type != 'other_non_financial') {
      if (gr.impact == 1) scaled_result = 10;
      else if (gr.impact == 2) scaled_result = 5;
      else scaled_result = 1;

      actual_result = gr.impact;
   }
}