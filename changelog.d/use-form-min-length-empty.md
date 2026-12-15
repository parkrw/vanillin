fix(use-form): minLength skips an empty field

An empty optional field passes its `minLength` rule; `required` judges emptiness.
