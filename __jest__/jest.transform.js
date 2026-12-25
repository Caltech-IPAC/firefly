// Custom Jest transform implementation that wraps babel-jest and injects our
// babel presets, so we don't have to use .babelrc.

/*eslint no-undef: "error"*/
/*eslint-env node*/

// Tests run with React Compiler, like the app. Set JEST_REACT_COMPILER=false to run them without it.
const useReactCompiler = process.env.JEST_REACT_COMPILER !== 'false';

module.exports = require('babel-jest').createTransformer({
  presets: [
      '@babel/preset-env',
      '@babel/preset-react',
     ],
    plugins:[
        ...(useReactCompiler ? ['react-compiler'] : []),    // has to be the first plugin
        '@babel/plugin-transform-runtime',
    ]
});
