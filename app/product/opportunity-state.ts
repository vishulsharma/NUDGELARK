export type OpportunityFormValues = {
  company: string;
  title: string;
  service: string;
  brief: string;
  source_reference: string;
  permission_basis: string;
  permission_attested: boolean;
};

export type OpportunityFormState = {
  attempt: number;
  message: string;
  values: OpportunityFormValues;
};

export const initialOpportunityFormState: OpportunityFormState = {
  attempt: 0,
  message: "",
  values: {
    company: "",
    title: "",
    service: "",
    brief: "",
    source_reference: "",
    permission_basis: "",
    permission_attested: false,
  },
};
