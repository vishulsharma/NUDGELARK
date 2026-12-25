export type ImportFormState = {
  attempt: number;
  message: string;
  values: {
    source_id: string;
    external_item_id: string;
    company: string;
    title: string;
    service: string;
    brief: string;
    source_reference: string;
  };
};

export const initialImportFormState: ImportFormState = {
  attempt: 0,
  message: "",
  values: {
    source_id: "",
    external_item_id: "",
    company: "",
    title: "",
    service: "",
    brief: "",
    source_reference: "",
  },
};
