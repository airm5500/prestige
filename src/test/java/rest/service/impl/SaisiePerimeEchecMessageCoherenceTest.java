package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TEmplacement;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TUser;
import dal.TWarehouse;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import javax.persistence.EntityManager;
import javax.persistence.NoResultException;
import javax.persistence.PersistenceException;
import javax.persistence.TypedQuery;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Journal appaul du 29/11 (A29-2) : la saisie d'un perime (gestionperime/add) renvoyait, en cas d'erreur, une reponse
 * sans « message » (« {} » ou « {success:false} ») ; l'ecran plantait sur object.message.match et la vendeuse voyait
 * une boite vide.
 * <p>
 * Regles verifiees sur des milliers de cas tires au hasard (graine fixe), sur les trois chemins de l'ajout (premiere
 * ligne du produit, meme lot qu'une ligne en cours, nouveau lot), avec ou sans panne :
 * <ul>
 * <li>la reponse a toujours un « success » booleen ;</li>
 * <li>un refus a toujours un message non vide ;</li>
 * <li>sans panne : success si et seulement si stock &gt;= quantite saisie + lignes en cours ; une ligne creee ou
 * augmentee seulement en cas de succes ;</li>
 * <li>panne (produit sans stock dans l'emplacement, date illisible, base en erreur a l'ecriture) : refus avec message,
 * rien d'ecrit.</li>
 * </ul>
 */
class SaisiePerimeEchecMessageCoherenceTest {

    private static final long GRAINE = 20261129L;
    private static final int CAS = 5000;

    enum Panne {
        AUCUNE, SANS_STOCK, DATE_ILLISIBLE, ECRITURE
    }

    /** base simulee : lignes en cours du produit, stock, panne ; compte les ecritures */
    static final class Base {
        final List<TWarehouse> lignes = new ArrayList<>();
        Integer stock;
        Panne panne;
        int ecritures;
    }

    @SuppressWarnings("unchecked")
    private static <T> TypedQuery<T> requete(Base base, String jpql) {
        return (TypedQuery<T>) Proxy.newProxyInstance(TypedQuery.class.getClassLoader(),
                new Class<?>[] { TypedQuery.class }, (proxy, m, args) -> {
                    switch (m.getName()) {
                    case "getResultList":
                        return new ArrayList<>(base.lignes);
                    case "getSingleResult":
                        if (base.panne == Panne.SANS_STOCK) {
                            throw new NoResultException("aucun stock");
                        }
                        TFamilleStock s = new TFamilleStock();
                        s.setIntNUMBERAVAILABLE(base.stock);
                        return s;
                    default:
                        return m.getReturnType().isInstance(proxy) ? proxy : null;
                    }
                });
    }

    private static EntityManager em(Base base) {
        return (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (proxy, m, args) -> {
                    switch (m.getName()) {
                    case "createQuery":
                        return requete(base, (String) args[0]);
                    case "find":
                        TFamille f = new TFamille();
                        f.setLgFAMILLEID((String) args[1]);
                        return f;
                    case "persist":
                    case "merge":
                        if (base.panne == Panne.ECRITURE) {
                            throw new PersistenceException("base en erreur");
                        }
                        base.ecritures++;
                        return "merge".equals(m.getName()) ? args[0] : null;
                    default:
                        return null;
                    }
                });
    }

    private static GestionPerimesServiceImpl service(Base base) throws Exception {
        GestionPerimesServiceImpl s = new GestionPerimesServiceImpl();
        Field f = GestionPerimesServiceImpl.class.getDeclaredField("em");
        f.setAccessible(true);
        f.set(s, em(base));
        return s;
    }

    @Test
    void reponseToujoursAvecSuccessEtMessageSiRefus() throws Exception {
        Random r = new Random(GRAINE);
        int[] chemins = new int[3];
        int[] pannes = new int[Panne.values().length];
        int succes = 0, refus = 0;
        for (int i = 0; i < CAS; i++) {
            Base base = new Base();
            base.panne = Panne.values()[r.nextInt(4) == 0 ? 0 : r.nextInt(Panne.values().length)];
            base.stock = r.nextInt(5) == 0 ? 0 : r.nextInt(60);
            TFamille produit = new TFamille();
            produit.setLgFAMILLEID("P" + r.nextInt(5));
            String[] lots = { "L1", "L2", "L3", "" };
            int nLignes = r.nextInt(4);
            int enCours = 0;
            for (int k = 0; k < nLignes; k++) {
                TWarehouse w = new TWarehouse();
                w.setLgWAREHOUSEID(UUID.randomUUID().toString());
                w.setLgFAMILLEID(produit);
                w.setIntNUMLOT(lots[k]);
                w.setIntNUMBER(1 + r.nextInt(10));
                enCours += w.getIntNUMBER();
                base.lignes.add(w);
            }
            int qte = 1 + r.nextInt(r.nextBoolean() ? 3 : 30);
            String lot = lots[r.nextInt(lots.length)];
            String date = base.panne == Panne.DATE_ILLISIBLE ? "01/11/26"
                    : "2026-1" + r.nextInt(3) + "-0" + (1 + r.nextInt(9));
            boolean memeLot = base.lignes.stream().anyMatch(w -> w.getIntNUMLOT().equals(lot));
            int chemin = base.lignes.isEmpty() ? 0 : memeLot ? 1 : 2;
            chemins[chemin]++;
            pannes[base.panne.ordinal()]++;
            TEmplacement e = new TEmplacement();
            e.setLgEMPLACEMENTID("1");
            TUser u = new TUser();
            u.setLgEMPLACEMENTID(e);

            JSONObject json = service(base).addPerime(produit.getLgFAMILLEID(), qte, lot, date, u);
            String cas = "cas " + i + " chemin " + chemin + " panne " + base.panne + " stock " + base.stock + " qte "
                    + qte + " en cours " + enCours + " : " + json;

            assertTrue(json.has("success") && json.get("success") instanceof Boolean, "success booleen, " + cas);
            boolean ok = json.getBoolean("success");
            if (!ok) {
                assertFalse(json.optString("message", "").trim().isEmpty(), "refus sans message, " + cas);
                assertEquals(0, base.ecritures, "refus avec ecriture, " + cas);
                refus++;
            } else {
                succes++;
                assertEquals(1, base.ecritures, "succes sans ecriture, " + cas);
            }
            /* la date ne sert qu'a une ligne nouvelle (chemins 0 et 2) ; sur le meme lot elle n'est pas lue */
            boolean panneEffective = base.panne == Panne.SANS_STOCK || base.panne == Panne.ECRITURE
                    || (base.panne == Panne.DATE_ILLISIBLE && chemin != 1);
            boolean stockSuffit = base.stock >= qte + (chemin == 0 ? 0 : enCours);
            if (panneEffective) {
                assertFalse(ok, "panne acceptee, " + cas);
            } else {
                assertEquals(stockSuffit, ok, "succes et stock, " + cas);
            }
        }
        for (int c : chemins) {
            assertTrue(c > 300, "chaque chemin est essaye");
        }
        for (int p : pannes) {
            assertTrue(p > 300, "chaque panne est essayee");
        }
        assertTrue(succes > 300 && refus > 300, "succes " + succes + ", refus " + refus);
    }
}
