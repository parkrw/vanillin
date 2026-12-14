fix(use-form): min and max skip an empty field

An empty optional field passes its `min` and `max` rules; `required` judges emptiness.
