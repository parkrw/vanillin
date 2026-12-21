build: each checkout keeps its own vite cache

Dev servers in worktrees that share one `node_modules` no longer break each other with `504 (Outdated Optimize Dep)`.
