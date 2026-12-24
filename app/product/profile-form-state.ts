export type ProfileFormValues = {
  services: string;
  target_customers: string;
  minimum_budget_inr: string;
};

export type ProfileFormState = {
  attempt: number;
  message: string;
  values: ProfileFormValues;
};
