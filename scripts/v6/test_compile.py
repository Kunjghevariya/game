import unittest
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
spec=spec_from_file_location("compile_architecture",Path(__file__).with_name("compile-architecture.py"))
c=module_from_spec(spec);spec.loader.exec_module(c)
def obs(**attrs):return {"attributes":attrs}
class CompileTests(unittest.TestCase):
    def test_identical_normalized_colours(self):
        fields,conflicts,unsupported=c.adjudicate([obs(facade_color="lightgrey"),obs(facade_color="#D3D3D3")])
        self.assertEqual(fields,{"facadeColor":"#d3d3d3"})
        self.assertEqual(conflicts,[])
        self.assertEqual(unsupported,[])
    def test_disagreeing_claims_are_not_rendered(self):
        fields,conflicts,_=c.adjudicate([obs(facade_color="white",num_floors=3),obs(facade_color="#ff0000",num_floors=3)])
        self.assertEqual(fields,{"floors":3})
        self.assertEqual(conflicts,["facadeColor"])
    def test_multicolour_and_unknown_remain_unsupported(self):
        fields,_,unsupported=c.adjudicate([obs(facade_color="white;pink",facade_material="plaste",roof_shape="many")])
        self.assertEqual(fields,{})
        self.assertEqual(set(unsupported),{"facadeColor","facadeMaterial","roofShape"})
    def test_height_is_never_render_attribute(self):
        fields,_,_=c.adjudicate([obs(height=20,min_height=4,roof_height=3,num_floors=4)])
        self.assertEqual(fields,{"floors":4})
if __name__=="__main__":unittest.main()
