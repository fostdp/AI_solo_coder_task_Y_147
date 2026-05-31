class MicroFrontendRegistry {
  constructor() {
    this.subApps = new Map();
    this.eventBus = new EventBus();
    this.sharedState = new SharedState();
  }

  register(config) {
    const { name, route, entry, port, mountPoint } = config;
    
    if (this.subApps.has(name)) {
      console.warn(`[Registry] Sub-app ${name} already registered, updating...`);
    }

    const subApp = {
      name,
      route,
      entry,
      port,
      mountPoint: mountPoint || `#subapp-${name}`,
      status: 'registered',
      instance: null,
      lifecycle: {
        bootstrap: null,
        mount: null,
        unmount: null,
        update: null
      }
    };

    this.subApps.set(name, subApp);
    this.eventBus.emit('subapp:registered', { name, route });
    
    return subApp;
  }

  async load(name) {
    const subApp = this.subApps.get(name);
    if (!subApp) {
      throw new Error(`Sub-app ${name} not found`);
    }

    if (subApp.status === 'loaded' || subApp.status === 'mounted') {
      return subApp;
    }

    subApp.status = 'loading';
    this.eventBus.emit('subapp:loading', { name });

    try {
      const module = await this.importModule(subApp);
      subApp.lifecycle = {
        bootstrap: module.bootstrap || (() => Promise.resolve()),
        mount: module.mount || (() => Promise.resolve()),
        unmount: module.unmount || (() => Promise.resolve()),
        update: module.update || null
      };
      subApp.status = 'loaded';
      this.eventBus.emit('subapp:loaded', { name });
      
      return subApp;
    } catch (error) {
      subApp.status = 'error';
      this.eventBus.emit('subapp:error', { name, error });
      throw error;
    }
  }

  async mount(name, props = {}) {
    const subApp = await this.load(name);
    
    if (subApp.status === 'mounted') {
      if (subApp.lifecycle.update) {
        await subApp.lifecycle.update(props);
      }
      return subApp;
    }

    subApp.status = 'mounting';
    this.eventBus.emit('subapp:mounting', { name });

    try {
      const container = document.querySelector(subApp.mountPoint);
      if (!container) {
        throw new Error(`Mount point ${subApp.mountPoint} not found`);
      }

      const appProps = {
        container,
        eventBus: this.eventBus,
        sharedState: this.sharedState,
        ...props
      };

      await subApp.lifecycle.bootstrap();
      await subApp.lifecycle.mount(appProps);
      
      subApp.status = 'mounted';
      subApp.instance = appProps;
      this.eventBus.emit('subapp:mounted', { name });
      
      return subApp;
    } catch (error) {
      subApp.status = 'error';
      this.eventBus.emit('subapp:error', { name, error });
      throw error;
    }
  }

  async unmount(name) {
    const subApp = this.subApps.get(name);
    if (!subApp || subApp.status !== 'mounted') {
      return;
    }

    subApp.status = 'unmounting';
    this.eventBus.emit('subapp:unmounting', { name });

    try {
      await subApp.lifecycle.unmount(subApp.instance);
      subApp.status = 'loaded';
      subApp.instance = null;
      this.eventBus.emit('subapp:unmounted', { name });
    } catch (error) {
      subApp.status = 'error';
      this.eventBus.emit('subapp:error', { name, error });
    }
  }

  getStatus(name) {
    const subApp = this.subApps.get(name);
    return subApp ? subApp.status : 'not_found';
  }

  getAllStatus() {
    const statuses = {};
    this.subApps.forEach((subApp, name) => {
      statuses[name] = subApp.status;
    });
    return statuses;
  }

  async importModule(subApp) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `/${subApp.name}/${subApp.entry}`;
      script.onload = () => {
        if (window[subApp.name]) {
          resolve(window[subApp.name]);
        } else {
          reject(new Error(`Module ${subApp.name} not found on window`));
        }
      };
      script.onerror = () => reject(new Error(`Failed to load ${subApp.name}`));
      document.head.appendChild(script);
    });
  }

  getRoute(name) {
    const subApp = this.subApps.get(name);
    return subApp ? subApp.route : null;
  }

  getMountPoint(name) {
    const subApp = this.subApps.get(name);
    return subApp ? subApp.mountPoint : null;
  }
}

class EventBus {
  constructor() {
    this.listeners = new Map();
  }

  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(callback);
    
    return () => this.off(event, callback);
  }

  off(event, callback) {
    const listeners = this.listeners.get(event);
    if (listeners) {
      listeners.delete(callback);
    }
  }

  emit(event, data) {
    const listeners = this.listeners.get(event);
    if (listeners) {
      listeners.forEach(callback => {
        try {
          callback(data);
        } catch (error) {
          console.error(`[EventBus] Error in listener for ${event}:`, error);
        }
      });
    }
  }

  once(event, callback) {
    const off = this.on(event, (data) => {
      callback(data);
      off();
    });
  }
}

class SharedState {
  constructor() {
    this.state = new Map();
    this.listeners = new Map();
  }

  set(key, value) {
    const oldValue = this.state.get(key);
    this.state.set(key, value);
    
    const listeners = this.listeners.get(key);
    if (listeners) {
      listeners.forEach(callback => {
        try {
          callback(value, oldValue);
        } catch (error) {
          console.error(`[SharedState] Error in listener for ${key}:`, error);
        }
      });
    }
  }

  get(key, defaultValue = null) {
    return this.state.has(key) ? this.state.get(key) : defaultValue;
  }

  delete(key) {
    this.state.delete(key);
  }

  subscribe(key, callback) {
    if (!this.listeners.has(key)) {
      this.listeners.set(key, new Set());
    }
    this.listeners.get(key).add(callback);
    
    return () => {
      const listeners = this.listeners.get(key);
      if (listeners) {
        listeners.delete(callback);
      }
    };
  }

  clear() {
    this.state.clear();
    this.listeners.clear();
  }
}

const registry = new MicroFrontendRegistry();

if (typeof window !== 'undefined') {
  window.__MICRO_FRONTEND_REGISTRY__ = registry;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MicroFrontendRegistry, EventBus, SharedState, registry };
}
