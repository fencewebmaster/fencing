/**
 * Fence Summary engine (/fence-summary) — the page's own localStorage, held in memory.
 * The admin and the planner share an origin: a saved quote restored into the real one would replace the planner's plan.
 */
(function(global) {
    'use strict';

    // Saved keys are the object's own properties: the planner scripts list them with Object.keys() and Object.entries().
    function MemoryStorage() {}

    Object.defineProperties(MemoryStorage.prototype, {
        length: {
            get: function() {
                return Object.keys(this).length;
            }
        },
        key: {
            value: function(index) {
                var key = Object.keys(this)[index];
                return key === undefined ? null : key;
            }
        },
        getItem: {
            value: function(key) {
                return Object.prototype.hasOwnProperty.call(this, key) ? this[key] : null;
            }
        },
        setItem: {
            value: function(key, value) {
                this[key] = String(value);
            }
        },
        removeItem: {
            value: function(key) {
                delete this[key];
            }
        },
        clear: {
            value: function() {
                Object.keys(this).forEach(function(key) {
                    delete this[key];
                }, this);
            }
        }
    });

    var ready = true;
    ['localStorage', 'sessionStorage'].forEach(function(name) {
        try {
            Object.defineProperty(global, name, { configurable: true, value: new MemoryStorage() });
        } catch (e) {}
        var held = null;
        try {
            held = global[name];
        } catch (e2) {}
        ready = ready && held instanceof MemoryStorage;
    });

    // The engine restores a plan only while this is true: a browser that keeps its own storage is never written to.
    global.fcFenceSummaryStorageReady = ready;
})(window);
