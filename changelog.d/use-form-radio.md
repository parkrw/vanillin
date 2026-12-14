fix(use-form): radios submit the picked value

Native radios that share a `register()` name keep their own `value`, the form checks the radio matching its value on registration, `setValue` and `reset`, and submit reads the checked one.
