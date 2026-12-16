import unittest
from enrich_buildings import run, observations, load
import tempfile, pathlib, json

def polygon(ident,x=72.81,y=21.19,w=.00010,h=.00010,props=None):
    return {"type":"Feature","id":ident,"properties":props or {},
        "geometry":{"type":"Polygon","coordinates":[[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]]}}
class Tests(unittest.TestCase):
    def test_exact_match_and_roof(self):
        b=polygon("original")
        o=polygon("source",props={"height":12,"roof_shape":"hipped","facade_color":"#123456"})
        r,a=run([b],{"overture":[o]})
        self.assertEqual(a["counts"]["matched"],1)
        self.assertEqual(r[0]["geometryPolicy"],"keep-existing")
        self.assertEqual(r[0]["observations"][0]["attributes"]["roof_shape"],"hipped")
        self.assertEqual(a["photoVerifiedFacades"],0)
    def test_reject_ambiguous_duplicates(self):
        r,a=run([polygon("base")],{"overture":[polygon("s1"),polygon("s2")]})
        self.assertEqual(a["counts"]["matched"],0)
    def test_no_wrong_adjacent(self):
        r,a=run([polygon("base")],{"overture":[polygon("s1",x=72.81012)]})
        self.assertEqual(a["counts"]["matched"],0)
    def test_no_merge(self):
        r,a=run([polygon("b1",w=.00005),polygon("b2",x=72.81005,w=.00005)],{"overture":[polygon("big")]})
        self.assertEqual(a["counts"]["matched"],0)
    def test_parts_require_parent_and_bounds(self):
        b=polygon("base"); o=polygon("src")
        good=polygon("good",w=.00005,h=.00005,props={"building_id":"src","min_height":5})
        bad=polygon("bad",x=72.811,props={"building_id":"src"})
        unlinked=polygon("unlinked",props={"building_id":"missing"})
        r,a=run([b],{"overture":[o]},[good,bad,unlinked])
        self.assertEqual([p["sourceId"] for p in r[0]["partsForReview"]],["good"])
        self.assertEqual(a["counts"]["parts_to_review"],1)
    def test_conflicts_and_unknown_not_filled(self):
        b=polygon("base"); o=polygon("source",props={"height":12})
        osm=polygon("way/1",props={"tags":{"height":"18 m","roof:shape":"gabled"}})
        r,a=run([b],{"overture":[o],"osm":[osm]})
        self.assertIn("height",r[0]["conflicts"])
        self.assertNotIn("facade_color",r[0]["observations"][0]["attributes"])
        self.assertEqual(a["counts"]["with_conflicts"],1)
    def test_numeric_validation(self):
        a=observations(polygon("a",props={"height":"NaN","roof_height":-1,"num_floors":3.5,"min_height":0}),"overture")
        self.assertEqual(a,{"min_height":0.0})
    def test_duplicate_baseline_ids(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/"input.json"
            p.write_text(json.dumps({"type":"FeatureCollection","features":[polygon("same"),polygon("same")]}))
            with self.assertRaises(ValueError): load(p)
if __name__=="__main__": unittest.main()
