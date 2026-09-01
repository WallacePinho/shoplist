import { Field, Input } from '@chakra-ui/react';
import { useState } from 'react';

import { formatQuantity, parseQuantity } from '@/shared/utils';

export interface QuantityInputProps {
  readonly value: number | null;
  readonly onChange: (value: number | null) => void;
  readonly disabled?: boolean;
  readonly label?: string;
  readonly inputId?: string;
}

export function QuantityInput({
  disabled = false,
  inputId,
  label = 'Quantidade',
  onChange,
  value,
}: QuantityInputProps) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const displayedText = focused ? text : value === null ? '' : formatQuantity(value);
  const parsed = displayedText.trim().length === 0 ? null : parseQuantity(displayedText);
  const invalid = displayedText.trim().length > 0 && (parsed === null || parsed <= 0);

  return (
    <Field.Root invalid={invalid}>
      <Field.Label htmlFor={inputId}>{label}</Field.Label>
      <Input
        disabled={disabled}
        id={inputId}
        inputMode="decimal"
        onBlur={() => {
          setFocused(false);
          if (displayedText.trim().length === 0) onChange(null);
          else if (parsed !== null && parsed > 0) {
            onChange(parsed);
            setText(formatQuantity(parsed));
          }
        }}
        onChange={(event) => setText(event.currentTarget.value)}
        onFocus={() => {
          setText(value === null ? '' : formatQuantity(value));
          setFocused(true);
        }}
        placeholder="Ex.: 1,5"
        value={displayedText}
      />
      {invalid ? <Field.ErrorText>Informe uma quantidade maior que zero.</Field.ErrorText> : null}
    </Field.Root>
  );
}
