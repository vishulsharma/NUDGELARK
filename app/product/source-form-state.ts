export type SourceFormState = {
  attempt: number;
  message: string;
  values: {
    kind: string;
    label: string;
    permission_evidence: string;
    permission_expires_at: string;
    permission_attested: boolean;
  };
};

export const initialSourceFormState: SourceFormState = {
  attempt: 0,
  message: "",
  values: {
    kind: "",
    label: "",
    permission_evidence: "",
    permission_expires_at: "",
    permission_attested: false,
  },
};
