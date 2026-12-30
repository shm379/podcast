const path = require('path')
const mix = require('laravel-mix')
const root = path.resolve(__dirname, '../..')
mix.setPublicPath('public')
  .js(path.join(root, 'resources/js/app.js'), 'public/js')
  .sass(path.join(root, 'resources/sass/app.scss'), 'public/css', {
    sassOptions: { fiber: false }
  })

mix.webpackConfig({
  resolveLoader: { modules: [path.join(__dirname, 'node_modules'), 'node_modules'] }
})
