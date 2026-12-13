# Advanced 2D Graphics Engine Architecture

```mermaid
flowchart TB

    %% =========================
    %% MATH LAYER
    %% =========================
    subgraph MATH["01 - Math Layer"]
        Vector["Vector2 / Vector3"]
        Matrix["Matrix3 / Matrix4"]
        MathUtils["Math Utilities"]
    end

    %% =========================
    %% CORE LAYER
    %% =========================
    subgraph CORE["02 - Core Layer"]
        Object["Object (Base)"]
        Transform["Transform"]
        Shape["Shape (Abstract)"]
        Event["Event System"]
    end

    %% =========================
    %% SCENE GRAPH
    %% =========================
    subgraph SCENE["03 - Scene Graph"]
        Scene["Scene (Root)"]
        Node["SceneNode"]
        Group["Group"]
        Camera["Camera"]
    end

    %% =========================
    %% SHAPE LAYER
    %% =========================
    subgraph SHAPES["04 - Shape Implementations"]
        Rect["Rectangle"]
        Circle["Circle"]
        Triangle["Triangle"]
        Sprite["Sprite"]
        Custom["CustomShape"]
    end

    %% =========================
    %% GEOMETRY
    %% =========================
    subgraph GEO["05 - Geometry Layer"]
        Geometry["Geometry"]
        Vertex["Vertex Data"]
        Index["Index Data"]
        Attributes["Attributes"]
    end

    %% =========================
    %% MATERIAL
    %% =========================
    subgraph MATERIAL["06 - Material Layer"]
        Material["Material"]
        Color["Color"]
        Texture["Texture"]
        Shader["Shader"]
        Program["Shader Program"]
    end

    %% =========================
    %% GPU
    %% =========================
    subgraph GPU["07 - GPU Resource Layer"]
        Buffer["GPU Buffer"]
        TextureGPU["GPU Texture"]
        VAO["Vertex Array / State"]
    end

    %% =========================
    %% RENDERING
    %% =========================
    subgraph RENDER["08 - Rendering Layer"]
        Renderer["Renderer"]
        Culling["Visibility Culling"]
        RenderQueue["Render Queue"]
        State["GPU State Manager"]
        Draw["Draw Calls"]
    end

    %% =========================
    %% INHERITANCE
    %% =========================
    Object -->|extends| Shape
    Shape -->|extends| Rect
    Shape -->|extends| Circle
    Shape -->|extends| Triangle
    Shape -->|extends| Sprite
    Shape -->|extends| Custom

    %% =========================
    %% CORE RELATIONSHIPS
    %% =========================
    Shape -->|has| Transform
    Shape -->|dispatches| Event
    Transform -->|uses| Vector
    Transform -->|uses| Matrix
    Transform -->|uses| MathUtils

    %% =========================
    %% SCENE RELATIONSHIPS
    %% =========================
    Scene -->|root| Node
    Node -->|contains| Group
    Node -->|has| Transform
    Node -->|has| Shape
    Scene -->|has| Camera
    Camera -->|uses| Matrix

    %% =========================
    %% GEOMETRY RELATIONSHIPS
    %% =========================
    Shape -->|references| Geometry
    Geometry --> Vertex
    Geometry --> Index
    Geometry --> Attributes

    %% =========================
    %% MATERIAL RELATIONSHIPS
    %% =========================
    Shape -->|references| Material
    Material --> Color
    Material --> Texture
    Material --> Program
    Program --> Shader

    %% =========================
    %% GPU RELATIONSHIPS
    %% =========================
    Geometry -->|uploads| Buffer
    Geometry -->|configures| VAO
    Texture -->|uploads| TextureGPU
    VAO -->|references| Buffer

    %% =========================
    %% RENDER PIPELINE
    %% =========================
    Scene -->|input| Renderer
    Camera -->|view / projection| Renderer

    Renderer --> Culling
    Culling --> RenderQueue
    RenderQueue --> State
    State -->|binds| Program
    State -->|binds| VAO
    State -->|binds| TextureGPU
    State --> Draw

    Draw -->|submits| Buffer

    %% =========================
    %% STYLING
    %% =========================
    classDef math fill:#fff0dc,stroke:#e58b22,color:#222
    classDef core fill:#e8eaff,stroke:#6469cf,color:#222
    classDef scene fill:#e0f2ff,stroke:#2885bd,color:#222
    classDef shapes fill:#e7f6e9,stroke:#329b52,color:#222
    classDef geometry fill:#fff4dc,stroke:#d69b22,color:#222
    classDef material fill:#f5e8ff,stroke:#9a55bd,color:#222
    classDef gpu fill:#ffe8e8,stroke:#d35c5c,color:#222
    classDef render fill:#dff7f2,stroke:#269b83,color:#222

    class Vector,Matrix,MathUtils math
    class Object,Transform,Shape,Event core
    class Scene,Node,Group,Camera scene
    class Rect,Circle,Triangle,Sprite,Custom shapes
    class Geometry,Vertex,Index,Attributes geometry
    class Material,Color,Texture,Shader,Program material
    class Buffer,TextureGPU,VAO gpu
    class Renderer,Culling,RenderQueue,State,Draw render
```

# Rendering Pipeline

```mermaid
flowchart TD

    A(["Application"])
    B["renderer.render(scene, camera)"]
    C["Update Scene Graph"]
    D["Calculate World Transforms"]
    E["Update Camera Matrices"]
    F["Traverse Scene"]
    G{"Shape visible?"}
    H["Skip Shape"]
    I["Add Shape to Render Queue"]
    J["Sort Render Queue"]
    K["Get Geometry"]
    L["Get Material"]
    M["Bind Shader Program"]
    N["Bind GPU Buffers"]
    O["Bind Textures"]
    P["Set Uniforms"]
    Q["Issue Draw Call"]
    R{"More Shapes?"}
    S["Restore / Reset GPU State"]
    T(["Frame Complete"])

    A --> B
    B --> C
    C --> D
    D --> E
    E --> F
    F --> G

    G -->|No| H
    H --> R

    G -->|Yes| I
    I --> J
    J --> K
    K --> L
    L --> M
    M --> N
    N --> O
    O --> P
    P --> Q
    Q --> R

    R -->|Yes| K
    R -->|No| S
    S --> T

    classDef start fill:#dff5e5,stroke:#299c52,color:#222
    classDef process fill:#e8f0ff,stroke:#4879c4,color:#222
    classDef decision fill:#fff0d9,stroke:#d99a25,color:#222
    classDef skip fill:#ffe6e6,stroke:#d45b5b,color:#222

    class A,T start
    class B,C,D,E,F,I,J,K,L,M,N,O,P,Q,S process
    class G,R decision
    class H skip
```
