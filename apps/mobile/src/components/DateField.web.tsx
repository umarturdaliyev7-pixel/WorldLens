import { Field } from "./ui";
import type { DateFieldProps } from "./DateField";

export const DateField = ({ label, value, onChange }: DateFieldProps) => <Field label={label} value={value} onChangeText={onChange} placeholder="2027-04-02" />;
