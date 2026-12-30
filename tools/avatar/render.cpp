// Render ortográfico de sólidos implícitos. Se ejecuta al diseñar los iconos,
// nunca en el teléfono. Las medidas y la distancia de unión se expresan en cm.
#include <algorithm>
#include <cmath>
#include <iostream>
#include <vector>

using namespace std;

struct V {
    float x, y, z;
    V operator+(V v) const { return {x+v.x, y+v.y, z+v.z}; }
    V operator-(V v) const { return {x-v.x, y-v.y, z-v.z}; }
    V operator*(float s) const { return {x*s, y*s, z*s}; }
    V operator*(V v) const { return {x*v.x, y*v.y, z*v.z}; }
};
istream& operator>>(istream& f, V& v) { return f >> v.x >> v.y >> v.z; }
float dot(V a, V b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
float length(V v) { return sqrtf(dot(v,v)); }
V unit(V a) { return a*(1/max(.0001f,length(a))); }
float positive(float v) { return max(0.f,v); }
float saturate(float v) { return clamp(v,0.f,1.f); }

struct Shape {
    int type, material;
    V center, x, y, z, radius;
    float blend, bevel;
    V inv;
    float distance(V point) const {
        V p = point-center;
        V q = {dot(x,p),dot(y,p),dot(z,p)};
        // Elipsoide y superelipsoide para los músculos y la silueta.
        if (type <= 1 || type == 5) {
            V a = q*inv;
            if (type == 5) {
                V b = a*a;
                float k = sqrtf(sqrtf(.48f*dot(b,b)+.52f*dot(a,a)*dot(a,a)));
                return (k-1)*k*k*k/max(.001f,length((b*a*.48f+a*(.52f*dot(a,a)))*inv));
            }
            if (type == 1) {
                V b = a*a;
                float k = sqrtf(sqrtf(dot(b,b)));
                return k*(k-1)*k*k/max(.001f,length(b*a*inv));
            }
            float k = length(a);
            return k*(k-1)/max(.001f,length(a*inv));
        }
        // Cápsula, cilindro y prisma con cantos redondeados.
        if (type == 2) {
            q.y = positive(fabsf(q.y)-radius.y);
            return length(q)-radius.x;
        }
        V b = {fabsf(q.x)-radius.x, fabsf(q.y)-radius.y, fabsf(q.z)-radius.z};
        if (type == 3) b = {sqrtf(q.x*q.x+q.z*q.z)-radius.x,b.y,-radius.x};
        return length({positive(b.x),positive(b.y),positive(b.z)})+min(0.f,max({b.x,b.y,b.z}))-bevel;
    }
};

// Cada rayo consulta solo las formas que intersectan su bloque de la imagen.
struct Tile {
    vector<Shape> shapes;
    float nearZ=-1000, farZ=1000;
    float field(V p, int& mat) const {
        float d = 1000, nearest = 1000;
        for (const auto& s : shapes) {
            float other = s.distance(p);
            // El color usa el sólido más próximo, sin acumular el sesgo de las uniones.
            float priority = other - (s.material == 2 ? .34f : 0);
            if (priority < nearest) { nearest = priority; mat = s.material; }
            float h = positive(s.blend-fabsf(d-other));
            d = min(d,other)-.25f*h*h/s.blend;
        }
        return d;
    }
    V normal(V p) const {
        int dummy;
        auto diff = [&](V e) { return field(p+e,dummy)-field(p-e,dummy); };
        return unit({diff({.06f,0,0}),diff({0,.06f,0}),diff({0,0,.06f})});
    }
};

struct Hit { float z=-1000; int material=0; V n={}; };
constexpr int tileSize=12;
struct Frame {
    int width, height, cols;
    float step, left, top;
    vector<Tile> tiles;
    vector<Hit> pixels;
    Frame(int w, int h, float scale, float x, float y):
        width(w),height(h),cols((w+tileSize-1)/tileSize),step(scale),left(x),top(y),
        tiles(cols*((h+tileSize-1)/tileSize)),pixels(w*h) {}
    void add(Shape s,V extent) {
        float span=tileSize*step;
        int x0=max(0,int((s.center.x-extent.x-left)/span));
        int x1=min(cols-1,int((s.center.x+extent.x-left)/span));
        int y0=max(0,int((s.center.y-extent.y-top)/span));
        int y1=min((height-1)/tileSize,int((s.center.y+extent.y-top)/span));
        s.inv = {1/s.radius.x,1/s.radius.y,1/s.radius.z};
        for(int y=y0; y<=y1; y++) for(int x=x0; x<=x1; x++) {
            Tile& t=tiles[y*cols+x];
            t.nearZ=max(t.nearZ,s.center.z+extent.z);
            t.farZ=min(t.farZ,s.center.z-extent.z);
            t.shapes.push_back(s);
        }
    }
    void trace() {
        for(int y=0;y<height;y++) for(int x=0;x<width;x++) {
            const Tile& t=tiles[(y/tileSize)*cols+x/tileSize];
            V p = {left+(x+.5f)*step,top+(y+.5f)*step,t.nearZ};
            int material=0;
            for(int i=0;i<125 && p.z>t.farZ;i++) {
                float d=t.field(p,material);
                if (d<.016f) {
                    pixels[y*width+x]={p.z,material,t.normal(p)};
                    break;
                }
                p.z-=.78f*d;
            }
        }
    }
    // Muestreo de la oclusión de contacto alrededor de la superficie visible.
    float occlusion(int x,int y,const Hit& hit) const {
        float sum=0;
        for(int i=0;i<36;i++) {
            float radius=(.48f+i*.30f)/step;
            int dx=roundf(cosf(i*2.4f)*radius),dy=roundf(sinf(i*2.4f)*radius);
            if(x+dx<0||x+dx>=width||y+dy<0||y+dy>=height) continue;
            float dz=pixels[(y+dy)*width+x+dx].z-hit.z;
            if(dz< -14 || dz>32) continue;
            V v={dx*step,dy*step,dz};
            float r=length(v);
            sum+=positive(dot(hit.n,v)/max(.02f,r)-.06f)/(1+r*r*.012f);
        }
        return min(.62f,sum*.081f);
    }
    V shade(int x,int y,const Hit& h) const {
        // Luz principal alta y suave, relleno lateral y dos luces de recorte.
        const V key=unit({-.65f,-.89f,.72f}), fill=unit({.86f,-.2f,.42f});
        const V eye={0,0,1},n=h.n;
        float diffuse=.415f+.54f*dot(n,key)+.123f*dot(n,fill)-.015f*n.y;
        float spec=powf(positive(dot(n,unit(key+eye))),24);
        float edge=powf(1-saturate(n.z),2);
        float rim=powf(positive(dot(n,unit({.93f,-.45f,.13f}))),6)+
                  .7f*powf(positive(dot(n,unit({-.98f,-.5f,.14f}))),9);
        float ao=1-occlusion(x,y,h);
        float k=clamp(diffuse,.02f,1.08f);
        V body={.225f+.80f*k,.26f+.78f*k,.33f+.74f*k};
        float shine=.145f*spec+.33f*rim;
        switch(h.material) {
            case 2: body={.38f+.73f*k,.009f+.15f*k,.045f+.18f*k}; shine*=.91f; break;
            case 3: body={.056f+.16f*k,.072f+.166f*k,.104f+.18f*k}; shine*=.44f; break;
            case 4: body={.045f+.14f*k,.05f+.15f*k,.075f+.17f*k}; shine*=.7f; break;
            case 5: body={.18f+.36f*k,.2f+.39f*k,.26f+.42f*k}; shine+=.27f*powf(positive(dot(n,unit(fill+eye))),32); break;
            case 6: body={.025f+.095f*k,.03f+.10f*k,.05f+.11f*k}; shine*=.35f; break;
        }
        return (body*(1-.38f*edge)+V{1,1,1}*shine)*ao;
    }
    void write(int samples) const {
        auto channel=[](float f){ return static_cast<unsigned char>(saturate(f)*255+.5f); };
        vector<unsigned char> data;
        for(int y=0;y<height;y+=samples) for(int x=0;x<width;x+=samples) {
            V rgb={}; int hits=0;
            for(int j=0;j<samples;j++) for(int i=0;i<samples;i++) {
                const Hit& h=pixels[(y+j)*width+x+i];
                if(h.material) {rgb=rgb+shade(x+i,y+j,h); hits++;}
            }
            rgb=rgb*(1.f/max(1,hits));
            data.insert(data.end(),{channel(rgb.x),channel(rgb.y),channel(rgb.z),channel(float(hits)/(samples*samples))});
        }
        cout.write(reinterpret_cast<const char*>(data.data()),data.size());
    }
};

int main() {
    int width,height,samples;
    float step,left,top;
    if(!(cin>>width>>height>>samples>>step>>left>>top)) return 1;
    Frame frame(width*samples,height*samples,step/samples,left,top);
    Shape s;
    V extent;
    while(cin>>s.type>>s.material>>s.center>>s.x>>s.y>>s.z>>s.radius>>s.blend>>s.bevel>>extent)
        frame.add(s,extent);
    if(!cin.eof()) return 1;
    frame.trace();
    frame.write(samples);
}
