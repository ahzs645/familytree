/**
 * The core's web navigation tables name icons from `lucide-react`. Nothing in
 * this app renders them (it uses lucide-react-native), so any icon asked for
 * is simply absent rather than bundling the whole web icon set.
 */
module.exports = new Proxy({ __esModule: true }, {
  get: (target, name) => (name in target ? target[name] : null),
});
