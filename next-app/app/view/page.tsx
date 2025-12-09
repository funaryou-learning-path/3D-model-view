'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Keep track of created object URLs to revoke them later
  const objectURLs = useRef<Map<string, string>>(new Map());
  const loadingManager = useRef<THREE.LoadingManager | null>(null);

  // Initialize LoadingManager
  useEffect(() => {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      // If the URL is data URI, return it as is
      if (url.startsWith('data:')) return url;

      // Extract filename from path (handle both blob: urls and relative paths)
      const normalizedUrl = url.replace(/^(\.?\/)+/, '');
      const filename = normalizedUrl.split('/').pop();

      if (filename && objectURLs.current.has(filename)) {
        return objectURLs.current.get(filename)!;
      }

      return url;
    });
    loadingManager.current = manager;
  }, []);

  // Initialize Three.js scene
  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe5e7eb);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      45,
      canvas.clientWidth / canvas.clientHeight,
      0.1,
      1000
    );
    camera.position.set(0, 0, 5);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace; // 色空間の設定
    rendererRef.current = renderer;

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.0); // 環境光を強める
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0); // 上からの光と下からの反射光
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 2.0); // メインライトを強める
    dirLight1.position.set(10, 10, 5);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0xffffff, 1.0); // バックライト
    dirLight2.position.set(-10, -10, -5);
    scene.add(dirLight2);

    // Mouse controls
    let isDragging = false;
    let previousMousePosition = { x: 0, y: 0 };
    let rotation = { x: 0, y: 0 };

    canvas.addEventListener('mousedown', (e: MouseEvent) => {
      isDragging = true;
      previousMousePosition = { x: e.clientX, y: e.clientY };
    });

    canvas.addEventListener('mousemove', (e: MouseEvent) => {
      if (isDragging && sceneRef.current?.children.length && sceneRef.current.children.length > 3) {
        const deltaX = e.clientX - previousMousePosition.x;
        const deltaY = e.clientY - previousMousePosition.y;

        rotation.y += deltaX * 0.01;
        rotation.x += deltaY * 0.01;

        const model = sceneRef.current.children[sceneRef.current.children.length - 1];
        if (model) {
          model.rotation.y = rotation.y;
          model.rotation.x = rotation.x;
        }

        previousMousePosition = { x: e.clientX, y: e.clientY };
      }
    });

    canvas.addEventListener('mouseup', () => {
      isDragging = false;
    });

    canvas.addEventListener('wheel', (e: WheelEvent) => {
      e.preventDefault();
      camera.position.z += e.deltaY * 0.01;
      camera.position.z = Math.max(0.5, Math.min(50, camera.position.z));
    }, { passive: false });

    // Handle window resize
    const handleResize = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };

    window.addEventListener('resize', handleResize);

    // Animation loop
    const animate = () => {
      requestAnimationFrame(animate);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, []);

  const handleFileProcess = useCallback((files: FileList) => {
    setError(null);
    if (files.length === 0) return;

    // Cleanup previous Blob URLs
    objectURLs.current.forEach((url) => URL.revokeObjectURL(url));
    objectURLs.current.clear();

    let mainFile: File | null = null;
    let mainExtension = '';

    // Register all files to the map
    Array.from(files).forEach((file) => {
      const url = URL.createObjectURL(file);
      objectURLs.current.set(file.name, url);

      const extension = file.name.split('.').pop()?.toLowerCase();
      if (extension && ['gltf', 'glb', 'fbx', 'obj'].includes(extension)) {
        mainFile = file;
        mainExtension = extension;
      }
    });

    if (!mainFile) {
      setError('Please provide a 3D model file (.gltf, .glb, .fbx, or .obj)');
      return;
    }

    setFileName(mainFile.name);
    // Note: We use the blob URL from the map for consistency
    const mainFileUrl = objectURLs.current.get(mainFile.name)!;
    setFileUrl(mainFileUrl);

    loadModel(mainFileUrl, mainExtension);
  }, []);

  const loadModel = (url: string, extension: string) => {
    const onLoad = (object: THREE.Group | THREE.Object3D | any) => {
      const scene = sceneRef.current;
      if (!scene) return;

      while (scene.children.length > 3) {
        scene.remove(scene.children[scene.children.length - 1]);
      }

      let model;
      if (extension === 'gltf' || extension === 'glb') {
        model = object.scene;
      } else {
        model = object;
      }

      // Center and scale model
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      const scale = 3 / maxDim;

      model.position.sub(center);
      model.scale.multiplyScalar(scale);

      scene.add(model);
    };

    const onError = (err: any) => {
      console.error('Error loading model:', err);
      setError('Failed to load model. Please try dragging texture files together with the model.');
    };

    const manager = loadingManager.current;

    switch (extension) {
      case 'gltf':
      case 'glb':
        new GLTFLoader(manager || undefined).load(url, onLoad, undefined, onError);
        break;
      case 'fbx':
        new FBXLoader(manager || undefined).load(url, onLoad, undefined, onError);
        break;
      case 'obj':
        new OBJLoader(manager || undefined).load(url, onLoad, undefined, onError);
        break;
    }
  };

  useEffect(() => {
    return () => {
      // Cleanup on unmount
      objectURLs.current.forEach((url) => URL.revokeObjectURL(url));
      objectURLs.current.clear();
    };
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      handleFileProcess(e.target.files);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.classList.add('border-indigo-500', 'bg-indigo-50');
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.classList.remove('border-indigo-500', 'bg-indigo-50');
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.classList.remove('border-indigo-500', 'bg-indigo-50');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileProcess(e.dataTransfer.files);
      e.dataTransfer.clearData();
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans text-gray-800">
      <header className="p-4 bg-white shadow-sm border-b z-10">
        <h1 className="text-xl font-bold tracking-tight">3D Model Viewer</h1>
      </header>

      <main className="flex-1 flex flex-col md:flex-row h-full overflow-hidden">
        <div className="w-full md:w-80 p-4 bg-white border-r flex flex-col gap-4 z-10 shadow-sm">
          <div
            className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center cursor-pointer hover:border-indigo-400 transition-colors bg-gray-50"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="flex flex-col items-center gap-2">
              <svg className="w-10 h-10 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v8" />
              </svg>
              <span className="text-sm font-medium text-gray-600">Drop files here</span>
              <span className="text-xs text-gray-400">Model + Textures</span>
              <span className="text-xs text-gray-400 mt-1">.glb .gltf .fbx .obj .png .jpg</span>
            </div>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept=".gltf,.glb,.fbx,.obj,.png,.jpg,.jpeg"
              multiple // 複数ファイル選択可能に
              className="hidden"
            />
          </div>

          {fileName && (
            <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-lg text-sm text-indigo-800 break-all">
              <span className="font-semibold block text-xs uppercase tracking-wider text-indigo-400 mb-1">Loaded File</span>
              {fileName}
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-100 rounded-lg text-sm text-red-600">
              {error}
            </div>
          )}

          <div className="mt-auto text-xs text-gray-400">
            <p>Controls:</p>
            <ul className="list-disc list-inside mt-1 space-y-1">
              <li>Left click: Rotate</li>
              <li>Scroll: Zoom</li>
            </ul>
          </div>
        </div>

        <div className="flex-1 relative bg-gray-100 overflow-hidden">
          <canvas ref={canvasRef} className="w-full h-full" />
          {!fileName && (
            <div className="absolute inset-0 flex items-center justify-center text-gray-400 pointer-events-none">
              <div className="text-center">
                <p className="text-lg font-medium">No Model Loaded</p>
                <p className="text-sm">Upload a file from the panel</p>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}