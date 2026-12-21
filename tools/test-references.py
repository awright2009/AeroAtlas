"""Offline regression checks for the October 2026 FAA snapshot."""
import io
import unittest
from pypdf import PdfReader
import references as refs

class Capture:
    def sendbytes(self,data,mime,source):
        self.mime=mime
        self.data=data

@unittest.skipUnless(refs.book.exists(),"Set AEROATLAS_REFS to the FAA snapshot")
class ReferenceTests(unittest.TestCase):
    def test_shared_pages(self):
        hicks=refs.entry("T67")[1]
        self.assertIn("123.05",hicks)
        self.assertNotIn("124.625",hicks)
        rockwall=refs.entry("F46")[1]
        self.assertIn("122.8",rockwall)
        self.assertNotIn("123.0",rockwall)
    def test_continuation(self):
        response=Capture()
        refs.serve(response,"/airport/KDFW/afd.pdf")
        self.assertEqual(response.mime,"application/pdf")
        self.assertEqual(len(PdfReader(io.BytesIO(response.data)).pages),3)
        self.assertIn("DFW TOWER",refs.entry("DFW")[1])
    def test_airports(self):
        for code in "KDFW KADS KRBD KGPM KGKY KDAL F46 KDTO KFTW KAFW T67 52F KLUD KXBP".split():
            self.assertIn("COMMUNICATIONS",refs.entry(refs.catalog[code])[1],code)

if __name__=="__main__":unittest.main()
