// @ts-check
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
	{ ignores: ['out/**', 'dist/**', '.vscode-test/**', 'node_modules/**'] },
	eslint.configs.recommended,
	...tseslint.configs.recommended,
	{
		files: ['**/*.ts'],
		rules: {
			semi: ['warn', 'always'],
			eqeqeq: ['warn', 'always'],
			curly: 'warn',
			// Providers implement VS Code signatures; unused parameters are expected.
			'@typescript-eslint/no-unused-vars': ['error', { args: 'none' }],
			// Removing any needs the refactors tracked in #26 and #30.
			'@typescript-eslint/no-explicit-any': 'warn',
		},
	},
);
