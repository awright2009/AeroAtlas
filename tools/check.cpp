#include "atlas_tile.hpp"
#include <iostream>
int main(){
    using namespace atlas;
    LatLon p{32.9,-97.4};
    auto t=locate(p,11);
    auto q=point(t);
    std::cout << "data/sectional/" << t.id() << ".webp\n";
    if(std::abs(q.lat-p.lat)>1e-8 || std::abs(q.lon-p.lon)>1e-8 || terrarium(128,1,128)!=1.5) return 1;
    return 0;
}
