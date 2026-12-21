#pragma once
// C++17. Input uses signed WGS84 degrees. XYZ origin is the north-west corner.
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <string>

namespace atlas {
struct LatLon { double lat, lon; };
struct Tile {
    unsigned z, x, y;
    double u, v; // fractional pixel position in tile (multiply by image width and height)
    std::string id() const {
        return std::to_string(z)+"/"+std::to_string(x)+"/"+std::to_string(y);
    }
};
inline constexpr double pi=3.14159265358979323846;
inline Tile locate(LatLon p, unsigned z) {
    if (z>30 || !(std::abs(p.lon)<=180 && std::abs(p.lat)<=90))
        throw std::out_of_range("Invalid coordinates or level");
    const double n=double(1u<<z);
    const double lat=std::clamp(p.lat,-85.0511287798066,85.0511287798066);
    const auto bound=[n](double a){return std::clamp(a,0.,std::nextafter(n,0.));};
    const double u=bound((p.lon+180)/360*n);
    const double v=bound((1-std::asinh(std::tan(lat*pi/180))/pi)*n*.5);
    return {z,unsigned(u),unsigned(v),u-std::floor(u),v-std::floor(v)};
}
inline LatLon point(const Tile &t) {
    double n=std::exp2(t.z);
    return {std::atan(std::sinh(pi*(1-2*(t.y+t.v)/n)))*180/pi,(t.x+t.u)*360/n-180};
}
inline double terrarium(unsigned char r,unsigned char g,unsigned char b) {
    return 256.*r+g+b/256.-32768.;
}
} // namespace atlas
