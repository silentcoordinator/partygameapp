interface Props {
  value: string
  onChange: (name: string) => void
}

export function NameField({ value, onChange }: Props) {
  return (
    <label className="field">
      Your name
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={16}
        autoComplete="given-name"
        enterKeyHint="go"
      />
    </label>
  )
}
